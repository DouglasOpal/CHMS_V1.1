const express = require("express");
const HousekeepingTask = require("../models/HousekeepingTask");
const Room = require("../models/Room");
const InventoryItem = require("../models/InventoryItem");
const RoomSupplyLog = require("../models/RoomSupplyLog");
const { requireAuth } = require("../middleware/auth");
const { requireGate } = require("../middleware/requireGate");

const router = express.Router();
router.use(requireAuth, requireGate("housekeeping"));

function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }

router.get("/tasks", async (req, res) => {
  const filter = req.query.type ? { type: req.query.type } : {};
  const tasks = await HousekeepingTask.find(filter)
    .populate("room").populate("assignedTo", "name").populate("resolvedBy", "name").populate("reportedBy", "name")
    .sort({ createdAt: -1 });
  res.json(tasks);
});

// POST /tasks  { roomId, type, assignedTo?, reportedIssue? }
// type "maintenance" records who filed the request (reportedBy); the
// dedicated maintenance-requests panel on the front end pulls type=maintenance.
router.post("/tasks", async (req, res) => {
  const { roomId, type, assignedTo, reportedIssue } = req.body;
  const task = await HousekeepingTask.create({
    room: roomId, type, assignedTo, reportedIssue,
    reportedBy: type === "maintenance" ? req.user.id : undefined,
  });
  res.status(201).json(task);
});

router.patch("/tasks/:id", async (req, res) => {
  const { status } = req.body;
  const update = { status };
  if (status === "done") { update.resolvedAt = new Date(); update.resolvedBy = req.user.id; }
  const task = await HousekeepingTask.findByIdAndUpdate(req.params.id, update, { new: true });
  if (!task) return res.status(404).json({ error: "Task not found." });
  res.json(task);
});

/**
 * POST /daily-cleaning/generate
 * Creates a "daily_cleaning" task for every currently occupied room, for
 * today's date -- idempotent: rooms that already have a daily_cleaning
 * task for today (any status) are skipped rather than duplicated, so this
 * is safe to click more than once in a day.
 */
router.post("/daily-cleaning/generate", async (req, res) => {
  const today = startOfDay(new Date());
  const occupiedRooms = await Room.find({ status: "occupied" });

  const existing = await HousekeepingTask.find({ type: "daily_cleaning", dueDate: today });
  const alreadyCovered = new Set(existing.map((t) => String(t.room)));

  const toCreate = occupiedRooms.filter((r) => !alreadyCovered.has(String(r._id))).map((r) => ({
    room: r._id, type: "daily_cleaning", dueDate: today, status: "pending",
  }));

  const created = toCreate.length ? await HousekeepingTask.insertMany(toCreate) : [];
  res.status(201).json({ created: created.length, skipped: occupiedRooms.length - created.length });
});

// GET /daily-cleaning/today -- today's routine cleaning tasks, one per occupied room
router.get("/daily-cleaning/today", async (req, res) => {
  const today = startOfDay(new Date());
  const tasks = await HousekeepingTask.find({ type: "daily_cleaning", dueDate: today }).populate("room").populate("resolvedBy", "name");
  res.json(tasks);
});

// Mark a room clean -- the room-status counterpart to resolving a cleaning task.
router.post("/rooms/:roomId/mark-clean", async (req, res) => {
  const room = await Room.findByIdAndUpdate(
    req.params.roomId,
    { status: "vacant_clean", lastCleanedBy: req.user.id, lastCleanedAt: new Date() },
    { new: true }
  );
  if (!room) return res.status(404).json({ error: "Room not found." });
  res.json(room);
});

router.get("/inventory", async (req, res) => {
  const items = await InventoryItem.find({ gate: "housekeeping" });
  res.json(items);
});

/**
 * Complimentary room accessories -- a record of what was restocked in a
 * room and when, distinct from the daily cleaning task itself. Depletes
 * the housekeeping InventoryItem stock (best-effort, same pattern as
 * Bar/Kitchen POS) but never posts any charge -- these are complimentary.
 */
router.get("/room-supplies", async (req, res) => {
  const filter = {};
  if (req.query.roomId) filter.room = req.query.roomId;
  const logs = await RoomSupplyLog.find(filter).populate("room", "roomNumber").populate("loggedBy", "name").sort({ createdAt: -1 }).limit(200);
  res.json(logs);
});

// POST /room-supplies  { roomId, items: [{ itemId?, itemName, qty }] }
router.post("/room-supplies", async (req, res) => {
  const { roomId, items } = req.body;
  if (!items?.length) return res.status(400).json({ error: "At least one item is required." });

  const log = await RoomSupplyLog.create({
    room: roomId, items: items.map((i) => ({ itemName: i.itemName, qty: Number(i.qty) || 0 })), loggedBy: req.user.id,
  });

  for (const line of items) {
    if (line.itemId) await InventoryItem.findByIdAndUpdate(line.itemId, { $inc: { quantitySKU: -(Number(line.qty) || 0) } });
  }

  res.status(201).json(log);
});

module.exports = router;
