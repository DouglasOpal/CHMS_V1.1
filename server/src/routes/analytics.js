const express = require("express");
const Room = require("../models/Room");
const Order = require("../models/Order");
const LaundryTicket = require("../models/LaundryTicket");
const Folio = require("../models/Folio");
const GeneratorLog = require("../models/GeneratorLog");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth); // dashboard/analytics is visible to every signed-in role, not gate-restricted

function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function addDays(d, n) { return new Date(d.getTime() + n * 24 * 60 * 60 * 1000); }

function requireFinanceView(req, res, next) {
  // Daily/period revenue detail and the sales-range export are more
  // sensitive than the general ops dashboard -- restrict to
  // manager/supervisor/admin, not every role.
  if (!["manager", "supervisor", "admin"].includes(req.user.role)) {
    return res.status(403).json({ error: "Manager, supervisor, or admin access required." });
  }
  next();
}

// GET /api/analytics/summary
router.get("/summary", requireFinanceView, async (req, res) => {
  const today = startOfDay(new Date());
  const sevenDaysAgo = addDays(today, -6);

  const [rooms, barOrders, kitchenOrders, laundryTickets, openFolios, generatorLogs] = await Promise.all([
    Room.find(),
    Order.find({ gate: "bar" }),
    Order.find({ gate: "kitchen" }),
    LaundryTicket.find({ kind: "guest" }),
    Folio.find({ status: "open" }),
    GeneratorLog.find(),
  ]);

  const occupied = rooms.filter((r) => r.status === "occupied").length;
  const revenueByGate = {
    bar: barOrders.reduce((s, o) => s + o.total, 0),
    kitchen: kitchenOrders.reduce((s, o) => s + o.total, 0),
    laundry: laundryTickets.reduce((s, t) => s + (t.chargeAmount || 0), 0),
  };
  const openBalances = openFolios.reduce((s, f) => s + f.balance(), 0);
  const fuelSpend = generatorLogs.reduce((s, l) => s + l.dieselPurchasedLitres * l.costPerLitre, 0);

  const trend = [];
  for (let i = 0; i < 7; i++) {
    const dayStart = addDays(sevenDaysAgo, i);
    const dayEnd = addDays(dayStart, 1);
    const inRange = (arr, field = "createdAt") => arr.filter((x) => x[field] >= dayStart && x[field] < dayEnd);
    trend.push({
      date: dayStart.toISOString().slice(0, 10),
      bar: inRange(barOrders).reduce((s, o) => s + o.total, 0),
      kitchen: inRange(kitchenOrders).reduce((s, o) => s + o.total, 0),
      laundry: inRange(laundryTickets).reduce((s, t) => s + (t.chargeAmount || 0), 0),
    });
  }

  const itemTotals = {};
  for (const o of [...barOrders, ...kitchenOrders]) {
    for (const line of o.items) {
      if (!itemTotals[line.name]) itemTotals[line.name] = { name: line.name, qty: 0, revenue: 0 };
      itemTotals[line.name].qty += line.qty;
      itemTotals[line.name].revenue += line.qty * line.price;
    }
  }
  const topItems = Object.values(itemTotals).sort((a, b) => b.qty - a.qty).slice(0, 5);

  res.json({
    occupancy: { occupied, total: rooms.length },
    revenueByGate,
    revenueToday: (() => {
      const inToday = (arr) => arr.filter((x) => x.createdAt >= today);
      return inToday(barOrders).reduce((s, o) => s + o.total, 0)
        + inToday(kitchenOrders).reduce((s, o) => s + o.total, 0)
        + inToday(laundryTickets).reduce((s, t) => s + (t.chargeAmount || 0), 0);
    })(),
    openBalances,
    fuelSpend,
    trend,
    topItems,
  });
});

/**
 * Fetches everything needed to compute revenue for any window inside
 * [rangeStart, rangeEnd) in one round trip. Orders/laundry tickets are
 * queried narrowed to the range at the DB level; folios are fetched in
 * full (open + closed) since a single folio can have charges/payments
 * spanning many different days, and we need both postedAt (accrual) and
 * receivedAt (cash-basis) filtering done in JS per sub-window anyway.
 */
async function fetchRevenueData(rangeStart, rangeEnd) {
  const [orders, laundryTickets, folios] = await Promise.all([
    Order.find({ createdAt: { $gte: rangeStart, $lt: rangeEnd } }).populate("room", "roomNumber").populate("servedBy", "name"),
    LaundryTicket.find({ kind: "guest", createdAt: { $gte: rangeStart, $lt: rangeEnd } }).populate("room", "roomNumber").populate("createdBy", "name"),
    Folio.find({}).populate("room", "roomNumber").populate("charges.postedBy", "name").populate("payments.receivedBy", "name"),
  ]);
  return { orders, laundryTickets, folios };
}

/**
 * Aggregates one window [windowStart, windowEnd) from already-fetched data
 * (see fetchRevenueData) -- distinguishes "sales" (accrual: charges posted,
 * regardless of payment status) from "collected" (cash basis: money
 * actually received, by method). transactions are only built when
 * requested since a multi-month range could produce a huge list.
 */
function aggregateWindow(windowStart, windowEnd, { orders, laundryTickets, folios }, includeTransactions) {
  const inWindow = (d) => d >= windowStart && d < windowEnd;

  const salesBySource = { bar: 0, kitchen: 0, laundry: 0, roomcharge: 0, other: 0 };
  const collectedByMethod = { cash: 0, card: 0, transfer: 0 };
  let outstanding = 0;
  const transactions = [];

  for (const o of orders) {
    if (!inWindow(new Date(o.createdAt))) continue;
    salesBySource[o.gate] = (salesBySource[o.gate] || 0) + o.total;
    const desc = `${o.items.map((i) => `${i.qty}x ${i.name}`).join(", ")}${o.room ? ` — Room ${o.room.roomNumber}` : ""}`;
    if (o.paymentMethod === "room_charge") {
      outstanding += o.total;
      if (includeTransactions) transactions.push({ time: o.createdAt, type: "sale (charged to room)", source: o.gate, description: desc, method: "room charge", amount: o.total, staff: o.servedBy?.name || "—" });
    } else {
      collectedByMethod[o.paymentMethod] = (collectedByMethod[o.paymentMethod] || 0) + o.total;
      if (includeTransactions) transactions.push({ time: o.createdAt, type: "sale", source: o.gate, description: desc, method: o.paymentMethod, amount: o.total, staff: o.servedBy?.name || "—" });
    }
  }

  for (const t of laundryTickets) {
    if (!inWindow(new Date(t.createdAt))) continue;
    salesBySource.laundry += t.chargeAmount || 0;
    if (t.chargeAmount > 0) {
      outstanding += t.chargeAmount;
      if (includeTransactions) {
        transactions.push({
          time: t.createdAt, type: "sale (charged to room)", source: "laundry",
          description: `${t.items.map((i) => `${i.qty}x ${i.item}`).join(", ")} — Room ${t.room?.roomNumber ?? ""}`,
          method: "room charge", amount: t.chargeAmount, staff: t.createdBy?.name || "—",
        });
      }
    }
  }

  for (const f of folios) {
    for (const c of f.charges) {
      if (!inWindow(new Date(c.postedAt))) continue;
      if (c.source === "roomcharge") {
        salesBySource.roomcharge += c.amount;
        outstanding += c.amount;
        if (includeTransactions) transactions.push({ time: c.postedAt, type: "sale (charged to room)", source: "reception", description: `${c.description} — Room ${f.room?.roomNumber ?? ""}`, method: "room charge", amount: c.amount, staff: c.postedBy?.name || "—" });
      } else if (!["bar", "kitchen", "laundry"].includes(c.source)) {
        salesBySource.other += c.amount;
      }
    }
    for (const p of f.payments) {
      if (!inWindow(new Date(p.receivedAt))) continue;
      collectedByMethod[p.method] = (collectedByMethod[p.method] || 0) + p.amount;
      if (includeTransactions) transactions.push({ time: p.receivedAt, type: "payment received", source: "reception", description: `Payment — Room ${f.room?.roomNumber ?? ""}`, method: p.method, amount: p.amount, staff: p.receivedBy?.name || "—" });
    }
  }

  if (includeTransactions) transactions.sort((a, b) => new Date(a.time) - new Date(b.time));

  const totalSales = Object.values(salesBySource).reduce((s, v) => s + v, 0);
  const totalCollected = Object.values(collectedByMethod).reduce((s, v) => s + v, 0);

  return {
    salesBySource: { ...salesBySource, total: totalSales },
    collectedByMethod: { ...collectedByMethod, total: totalCollected },
    outstanding,
    ...(includeTransactions ? { transactions } : {}),
  };
}

async function computeDailyRevenue(dateStr) {
  const day = dateStr ? new Date(dateStr) : new Date();
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  const data = await fetchRevenueData(dayStart, dayEnd);
  return { date: dayStart.toISOString().slice(0, 10), ...aggregateWindow(dayStart, dayEnd, data, true) };
}

// GET /api/analytics/daily-revenue?date=YYYY-MM-DD
router.get("/daily-revenue", requireFinanceView, async (req, res) => {
  const report = await computeDailyRevenue(req.query.date);
  res.json(report);
});

// GET /api/analytics/daily-revenue/csv?date=YYYY-MM-DD
router.get("/daily-revenue/csv", requireFinanceView, async (req, res) => {
  const report = await computeDailyRevenue(req.query.date);

  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [];
  lines.push(`Daily Revenue Report — ${report.date}`);
  lines.push("");
  lines.push("Sales by source (accrual — charges posted, regardless of payment status)");
  lines.push("Source,Amount");
  Object.entries(report.salesBySource).forEach(([k, v]) => lines.push(`${esc(k)},${v}`));
  lines.push("");
  lines.push("Collected by payment method (cash basis — money actually received today)");
  lines.push("Method,Amount");
  Object.entries(report.collectedByMethod).forEach(([k, v]) => lines.push(`${esc(k)},${v}`));
  lines.push("");
  lines.push(`Outstanding (charged to room today, not yet collected),${report.outstanding}`);
  lines.push("");
  lines.push("Transaction detail");
  lines.push("Time,Type,Source,Description,Method,Amount,Staff");
  report.transactions.forEach((t) => {
    lines.push([new Date(t.time).toLocaleString(), t.type, t.source, t.description, t.method, t.amount, t.staff].map(esc).join(","));
  });

  const csv = lines.join("\n");
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="daily-revenue-${report.date}.csv"`);
  res.send(csv);
});

/**
 * GET /api/analytics/sales-summary
 * Powers the Dashboard's Day / Week / Month / YTD revenue cards, combined
 * across all fronts. "Week" = rolling last 7 days (matches the existing
 * 7-day trend chart); "Month" = calendar month-to-date; "YTD" = Jan 1 of
 * the current year to now. All four windows are computed from ONE fetch
 * (bounded by the YTD window, the largest) rather than four separate
 * round trips.
 */
router.get("/sales-summary", requireFinanceView, async (req, res) => {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = addDays(todayStart, 1);
  const weekStart = addDays(todayStart, -6);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);

  const data = await fetchRevenueData(yearStart, todayEnd);

  res.json({
    today: aggregateWindow(todayStart, todayEnd, data, false),
    week: aggregateWindow(weekStart, todayEnd, data, false),
    month: aggregateWindow(monthStart, todayEnd, data, false),
    ytd: aggregateWindow(yearStart, todayEnd, data, false),
    asOf: now.toISOString(),
  });
});

function parseRangeParams(query) {
  const end = query.end ? startOfDay(new Date(query.end)) : startOfDay(new Date());
  const start = query.start ? startOfDay(new Date(query.start)) : addDays(end, -6);
  const endExclusive = addDays(end, 1);
  const groupBy = ["day", "week", "month"].includes(query.groupBy) ? query.groupBy : "day";
  return { start, endExclusive, groupBy };
}

// Splits [start, endExclusive) into labeled buckets for the requested grouping.
function buildBuckets(start, endExclusive, groupBy) {
  const buckets = [];
  if (groupBy === "day") {
    for (let d = start; d < endExclusive; d = addDays(d, 1)) {
      buckets.push({ label: d.toISOString().slice(0, 10), start: d, end: addDays(d, 1) });
    }
  } else if (groupBy === "week") {
    for (let d = start; d < endExclusive; d = addDays(d, 7)) {
      const bucketEnd = new Date(Math.min(addDays(d, 7).getTime(), endExclusive.getTime()));
      buckets.push({ label: `Week of ${d.toISOString().slice(0, 10)}`, start: d, end: bucketEnd });
    }
  } else {
    // month
    let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cursor < endExclusive) {
      const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      const bucketStart = cursor > start ? cursor : start;
      const bucketEnd = monthEnd < endExclusive ? monthEnd : endExclusive;
      buckets.push({ label: `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`, start: bucketStart, end: bucketEnd });
      cursor = monthEnd;
    }
  }
  return buckets;
}

async function computeSalesRange(query) {
  const { start, endExclusive, groupBy } = parseRangeParams(query);
  const data = await fetchRevenueData(start, endExclusive);
  const buckets = buildBuckets(start, endExclusive, groupBy);

  const rows = buckets.map((b) => {
    const agg = aggregateWindow(b.start, b.end, data, false);
    return { period: b.label, ...agg };
  });

  const grand = aggregateWindow(start, endExclusive, data, false);

  return {
    start: start.toISOString().slice(0, 10),
    end: addDays(endExclusive, -1).toISOString().slice(0, 10),
    groupBy,
    rows,
    grandTotal: grand,
  };
}

// GET /api/analytics/sales-range?start=YYYY-MM-DD&end=YYYY-MM-DD&groupBy=day|week|month
router.get("/sales-range", requireFinanceView, async (req, res) => {
  const report = await computeSalesRange(req.query);
  res.json(report);
});

// GET /api/analytics/sales-range/csv?start=&end=&groupBy=
router.get("/sales-range/csv", requireFinanceView, async (req, res) => {
  const report = await computeSalesRange(req.query);

  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [];
  lines.push(`Sales Record — ${report.start} to ${report.end} (grouped by ${report.groupBy})`);
  lines.push("");
  lines.push("Period,Bar,Kitchen,Laundry,Room Charge,Other,Total Sales,Collected Cash,Collected Card,Collected Transfer,Total Collected,Outstanding");
  report.rows.forEach((r) => {
    lines.push([
      r.period, r.salesBySource.bar, r.salesBySource.kitchen, r.salesBySource.laundry, r.salesBySource.roomcharge, r.salesBySource.other, r.salesBySource.total,
      r.collectedByMethod.cash, r.collectedByMethod.card, r.collectedByMethod.transfer, r.collectedByMethod.total, r.outstanding,
    ].map(esc).join(","));
  });
  lines.push("");
  const g = report.grandTotal;
  lines.push([
    "GRAND TOTAL", g.salesBySource.bar, g.salesBySource.kitchen, g.salesBySource.laundry, g.salesBySource.roomcharge, g.salesBySource.other, g.salesBySource.total,
    g.collectedByMethod.cash, g.collectedByMethod.card, g.collectedByMethod.transfer, g.collectedByMethod.total, g.outstanding,
  ].map(esc).join(","));

  const csv = lines.join("\n");
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="sales-record-${report.start}-to-${report.end}.csv"`);
  res.send(csv);
});

module.exports = router;
