const express = require("express");
const mongoose = require("mongoose");
const Room = require("../models/Room");
const Reservation = require("../models/Reservation");
const Folio = require("../models/Folio");
const PolicyRule = require("../models/PolicyRule");
const Company = require("../models/Company");
const { requireAuth } = require("../middleware/auth");
const { requireGate } = require("../middleware/requireGate");

const router = express.Router();
router.use(requireAuth); // room status is needed by every front, not just reception -- see below

const DAY_MS = 24 * 60 * 60 * 1000;
function nightsBetween(checkIn, checkOut) {
  return Math.max(1, Math.ceil((new Date(checkOut) - new Date(checkIn)) / DAY_MS));
}

// GET /api/reception/rooms -- deliberately NOT gated to "reception" only.
// Bar, Kitchen, Housekeeping, and Laundry all need room status/numbers
// (e.g. to populate a "charge to room" dropdown), so any authenticated
// staff member can read it. Everything that actually manages reservations,
// check-in/out, and folios below this is still reception-gated.
router.get("/rooms", async (req, res) => {
  const rooms = await Room.find().sort({ roomNumber: 1 }).populate("lastCleanedBy", "name");
  res.json(rooms);
});

router.use(requireGate("reception"));

// GET /api/reception/reservations?status=booked
router.get("/reservations", async (req, res) => {
  const filter = req.query.status ? { status: req.query.status } : {};
  const reservations = await Reservation.find(filter).populate("room").populate("company").populate("createdBy", "name").populate("checkedInBy", "name").populate("checkedOutBy", "name").sort({ checkIn: 1 });
  res.json(reservations);
});

// POST /api/reception/reservations  { guestName, guestPhone, roomId, checkIn, nights, rateAgreed, notes }
// Accepts either `nights` (preferred -- number of nights booked) or an explicit
// `checkOut` date for backward compatibility; nights takes precedence.
router.post("/reservations", async (req, res) => {
  const { guestName, guestPhone, roomId, checkIn, nights, checkOut, rateAgreed, notes } = req.body;
  const resolvedCheckOut = nights
    ? new Date(new Date(checkIn).getTime() + Number(nights) * DAY_MS)
    : new Date(checkOut);

  const reservation = await Reservation.create({
    guestName, guestPhone, room: roomId, checkIn, checkOut: resolvedCheckOut, rateAgreed, notes,
    createdBy: req.user.id,
  });
  res.status(201).json(reservation);
});

// Shared by both single check-in and group (company) check-in below.
async function performCheckIn(reservation, userId) {
  reservation.status = "checked_in";
  reservation.actualCheckIn = new Date();
  reservation.checkedInBy = userId;
  await reservation.save();

  await Room.findByIdAndUpdate(reservation.room, { status: "occupied" });
  const folio = await Folio.create({ reservation: reservation._id, room: reservation.room });

  const nights = nightsBetween(reservation.checkIn, reservation.checkOut);
  folio.charges.push({
    source: "roomcharge",
    description: `Room charge — ${nights} night(s) @ ${reservation.rateAgreed}/night`,
    amount: nights * reservation.rateAgreed,
    postedBy: userId,
  });
  await folio.save();
  return { folio, nights };
}

// POST /api/reception/checkin/:reservationId
// Marks the room occupied, opens a fresh folio for the stay, and immediately
// posts the room charge for the full booked stay (nights * rateAgreed) --
// so the folio always reflects the full expected bill from check-in onward,
// not just incidental charges from other sales points.
router.post("/checkin/:reservationId", async (req, res) => {
  const reservation = await Reservation.findById(req.params.reservationId);
  if (!reservation) return res.status(404).json({ error: "Reservation not found." });
  if (reservation.status === "checked_in") return res.status(400).json({ error: "Already checked in." });

  const { folio, nights } = await performCheckIn(reservation, req.user.id);
  res.json({ reservation, folio, nights });
});

// POST /api/reception/extend/:reservationId  { additionalNights }
// Extends an in-progress stay and posts the extra room charge immediately --
// the folio and checkout date stay in sync with each other automatically.
router.post("/extend/:reservationId", async (req, res) => {
  const { additionalNights } = req.body;
  const nights = Number(additionalNights);
  if (!nights || nights < 1) return res.status(400).json({ error: "additionalNights must be a positive number." });

  const reservation = await Reservation.findById(req.params.reservationId);
  if (!reservation) return res.status(404).json({ error: "Reservation not found." });
  if (reservation.status !== "checked_in") return res.status(400).json({ error: "Only a checked-in stay can be extended." });

  const folio = await Folio.findOne({ reservation: reservation._id, status: "open" });
  if (!folio) return res.status(404).json({ error: "Open folio not found for this stay." });

  const amount = nights * reservation.rateAgreed;
  folio.charges.push({
    source: "roomcharge",
    description: `Extension — ${nights} night(s) @ ${reservation.rateAgreed}/night`,
    amount,
    postedBy: req.user.id,
  });
  await folio.save();

  reservation.checkOut = new Date(new Date(reservation.checkOut).getTime() + nights * DAY_MS);
  await reservation.save();

  res.json({ reservation, folio });
});

// GET /api/reception/folios/:roomId  -- live, itemized bill for a room's current open folio
router.get("/folios/:roomId", async (req, res) => {
  const folio = await Folio.findOne({ room: req.params.roomId, status: "open" }).populate("room").populate("charges.postedBy", "name").populate("payments.receivedBy", "name");
  if (!folio) return res.status(404).json({ error: "No open folio for this room." });
  res.json({ ...folio.toObject(), balance: folio.balance() });
});

// GET /api/reception/folios/reservation/:reservationId -- looks up a folio by
// its reservation regardless of open/closed status, so a past (checked-out)
// stay's bill can still be reprinted from the transaction history list.
router.get("/folios/reservation/:reservationId", async (req, res) => {
  const folio = await Folio.findOne({ reservation: req.params.reservationId }).populate("room").populate("charges.postedBy", "name").populate("payments.receivedBy", "name");
  if (!folio) return res.status(404).json({ error: "No folio found for this reservation." });
  res.json({ ...folio.toObject(), balance: folio.balance() });
});

// POST /api/reception/folios/:roomId/payments  { amount, method }
router.post("/folios/:roomId/payments", async (req, res) => {
  const { amount, method } = req.body;
  const folio = await Folio.findOne({ room: req.params.roomId, status: "open" });
  if (!folio) return res.status(404).json({ error: "No open folio for this room." });
  folio.payments.push({ amount, method, receivedBy: req.user.id });
  await folio.save();
  res.json({ ...folio.toObject(), balance: folio.balance() });
});

// Shared by both single checkout and group (company) checkout below.
// Returns { ok: true, folio } on success, or { ok: false, error, folio? }
// if there's an outstanding balance -- caller decides how to report that.
async function performCheckout(reservation, userId) {
  const folio = await Folio.findOne({ reservation: reservation._id, status: "open" });
  if (!folio) return { ok: false, error: "Open folio not found for this stay." };

  const now = new Date();
  const scheduledCheckout = new Date(reservation.checkOut);
  if (now > scheduledCheckout) {
    const hoursLate = Math.ceil((now - scheduledCheckout) / (1000 * 60 * 60));
    const rule = await PolicyRule.findOne({ key: "late_checkout_fee_per_hour" });
    if (rule && hoursLate > 0) {
      folio.charges.push({
        source: "latecheckout",
        description: `Late checkout — ${hoursLate} hour(s) over`,
        amount: hoursLate * rule.value,
        postedBy: userId,
      });
      await folio.save();
    }
  }

  const balance = folio.balance();
  if (balance > 0) return { ok: false, error: `Outstanding balance of ${balance}.`, folio };

  folio.status = "closed";
  await folio.save();
  reservation.status = "checked_out";
  reservation.actualCheckOut = now;
  reservation.checkedOutBy = userId;
  await reservation.save();
  await Room.findByIdAndUpdate(reservation.room, { status: "vacant_dirty" });

  return { ok: true, folio };
}

// POST /api/reception/checkout/:reservationId
// Applies late-checkout policy automatically, then requires balance = 0 to close.
router.post("/checkout/:reservationId", async (req, res) => {
  const reservation = await Reservation.findById(req.params.reservationId);
  if (!reservation) return res.status(404).json({ error: "Reservation not found." });

  const result = await performCheckout(reservation, req.user.id);
  if (!result.ok) return res.status(400).json({ error: `${result.error} Collect payment before checkout.`, folio: result.folio });

  res.json({ reservation, folio: result.folio });
});

/* ---------------- Companies & group (multi-room) bookings ---------------- */

// GET /api/reception/companies
router.get("/companies", async (req, res) => {
  const companies = await Company.find().sort({ name: 1 });
  res.json(companies);
});

// POST /api/reception/companies  { name, contactPerson, phone, email, billingAddress }
router.post("/companies", async (req, res) => {
  const company = await Company.create(req.body);
  res.status(201).json(company);
});

// POST /api/reception/reservations/company-group
// { companyId, checkIn, nights, rooms: [{ roomId, guestName, rateAgreed }] }
// Creates one Reservation per room, all sharing a bookingGroupId so they can
// be checked in/out and billed together as a single company booking.
router.post("/reservations/company-group", async (req, res) => {
  const { companyId, checkIn, nights, rooms } = req.body;
  if (!companyId) return res.status(400).json({ error: "companyId is required." });
  if (!rooms?.length) return res.status(400).json({ error: "At least one room is required." });

  const company = await Company.findById(companyId);
  if (!company) return res.status(404).json({ error: "Company not found." });

  const checkOut = new Date(new Date(checkIn).getTime() + Number(nights) * DAY_MS);
  const bookingGroupId = new mongoose.Types.ObjectId().toString();

  const reservations = await Reservation.insertMany(
    rooms.map((r) => ({
      guestName: r.guestName || company.name,
      room: r.roomId,
      checkIn, checkOut, rateAgreed: r.rateAgreed,
      reservationType: "company", company: companyId, bookingGroupId,
      createdBy: req.user.id,
    }))
  );

  res.status(201).json({ bookingGroupId, reservations });
});

// GET /api/reception/reservations/group/:bookingGroupId
// All reservations (any status) in a company booking group, each with its
// folio if one exists yet -- powers the combined payment advice.
router.get("/reservations/group/:bookingGroupId", async (req, res) => {
  const reservations = await Reservation.find({ bookingGroupId: req.params.bookingGroupId }).populate("room").populate("company").populate("checkedInBy", "name").populate("checkedOutBy", "name");
  if (!reservations.length) return res.status(404).json({ error: "Booking group not found." });

  const folios = await Folio.find({ reservation: { $in: reservations.map((r) => r._id) } }).populate("charges.postedBy", "name").populate("payments.receivedBy", "name");
  const folioByReservation = Object.fromEntries(folios.map((f) => [String(f.reservation), f]));

  res.json({
    company: reservations[0].company,
    bookingGroupId: req.params.bookingGroupId,
    rooms: reservations.map((r) => ({
      reservation: r,
      folio: folioByReservation[String(r._id)] ? { ...folioByReservation[String(r._id)].toObject(), balance: folioByReservation[String(r._id)].balance() } : null,
    })),
  });
});

// POST /api/reception/checkin-group/:bookingGroupId -- checks in every
// still-booked room in the group at once.
router.post("/checkin-group/:bookingGroupId", async (req, res) => {
  const reservations = await Reservation.find({ bookingGroupId: req.params.bookingGroupId, status: "booked" });
  if (!reservations.length) return res.status(404).json({ error: "No bookable rooms found in this group." });

  const results = [];
  for (const reservation of reservations) {
    const { folio, nights } = await performCheckIn(reservation, req.user.id);
    results.push({ reservationId: reservation._id, room: reservation.room, nights, folioId: folio._id });
  }
  res.json({ checkedIn: results.length, results });
});

// POST /api/reception/checkout-group/:bookingGroupId -- best-effort: attempts
// checkout for every checked-in room in the group, reporting per-room
// success/failure (e.g. a room with an unpaid balance) rather than failing
// the whole group if one room isn't settled yet.
router.post("/checkout-group/:bookingGroupId", async (req, res) => {
  const reservations = await Reservation.find({ bookingGroupId: req.params.bookingGroupId, status: "checked_in" });
  if (!reservations.length) return res.status(404).json({ error: "No checked-in rooms found in this group." });

  const succeeded = [];
  const failed = [];
  for (const reservation of reservations) {
    const result = await performCheckout(reservation, req.user.id);
    if (result.ok) succeeded.push({ reservationId: reservation._id, room: reservation.room });
    else failed.push({ reservationId: reservation._id, room: reservation.room, error: result.error });
  }
  res.json({ succeeded, failed });
});

// POST /api/reception/no-show/:reservationId
// Marks a not-yet-checked-in reservation as a no-show. Per policy, the
// no-show fee only applies to COMPANY bookings (a percentage of the first
// night's rate, from the "no_show_fee" policy rule) -- individual walk-in
// reservations are simply cancelled with no charge. A closed folio is
// still created for a company no-show so the fee is billable/printable
// even though the guest never actually stayed.
router.post("/no-show/:reservationId", async (req, res) => {
  const reservation = await Reservation.findById(req.params.reservationId);
  if (!reservation) return res.status(404).json({ error: "Reservation not found." });
  if (reservation.status !== "booked") return res.status(400).json({ error: "Only a not-yet-checked-in reservation can be marked no-show." });

  reservation.status = "cancelled";
  reservation.noShow = true;

  let folio = null;
  if (reservation.reservationType === "company") {
    const rule = await PolicyRule.findOne({ key: "no_show_fee" });
    const feePct = rule ? rule.value : 0;
    const fee = Math.round(reservation.rateAgreed * (feePct / 100));
    folio = await Folio.create({
      reservation: reservation._id, room: reservation.room, status: "closed",
      charges: [{ source: "fine", description: `No-show fee (${feePct}% of first night)`, amount: fee, postedBy: req.user.id }],
    });
    reservation.noShowFeeCharged = true;
  }

  await reservation.save();
  res.json({ reservation, folio });
});

module.exports = router;
