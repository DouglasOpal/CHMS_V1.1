const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const StoreItem = require("../models/StoreItem");
const InventoryItem = require("../models/InventoryItem");
const User = require("../models/User");
const { requireAuth } = require("../middleware/auth");
const { requireSupervisor } = require("../middleware/requireSupervisor");

const router = express.Router();
router.use(requireAuth, requireSupervisor);

function generateTempPassword() {
  // Readable-ish temp password: e.g. "df3ktm9a" -- easy to read aloud/type,
  // not meant to be long-lived (mustChangePassword forces a real one).
  return crypto.randomBytes(6).toString("hex");
}

/* ---------------- Central store ---------------- */

router.get("/store", async (req, res) => {
  const items = await StoreItem.find().sort({ name: 1 });
  res.json(items);
});

router.post("/store", async (req, res) => {
  const { name, unit, quantity = 0, costPrice = 0, reorderLevel = 0 } = req.body;
  const item = await StoreItem.create({ name, unit, quantity, costPrice, reorderLevel });
  res.status(201).json(item);
});

router.patch("/store/:id", async (req, res) => {
  const { name, unit, quantity, costPrice, reorderLevel } = req.body;
  const update = {};
  if (name !== undefined) update.name = name;
  if (unit !== undefined) update.unit = unit;
  if (quantity !== undefined) update.quantity = quantity;
  if (costPrice !== undefined) update.costPrice = costPrice;
  if (reorderLevel !== undefined) update.reorderLevel = reorderLevel;
  const item = await StoreItem.findByIdAndUpdate(req.params.id, update, { new: true });
  if (!item) return res.status(404).json({ error: "Store item not found." });
  res.json(item);
});

router.delete("/store/:id", async (req, res) => {
  const item = await StoreItem.findByIdAndDelete(req.params.id);
  if (!item) return res.status(404).json({ error: "Store item not found." });
  res.json({ deleted: true });
});

// POST /store/:id/transfer  { gate, quantity, sellPrice? }
// Moves stock from the central store to a front's own inventory. If the
// front doesn't have this item yet, it's created; if it does, quantity is
// topped up and sellPrice is updated if provided.
router.post("/store/:id/transfer", async (req, res) => {
  const { gate, quantity, sellPrice } = req.body;
  const qty = Number(quantity);
  if (!qty || qty <= 0) return res.status(400).json({ error: "quantity must be a positive number." });
  if (!["bar", "kitchen", "housekeeping"].includes(gate)) return res.status(400).json({ error: "Invalid gate for inventory transfer." });

  const storeItem = await StoreItem.findById(req.params.id);
  if (!storeItem) return res.status(404).json({ error: "Store item not found." });
  if (storeItem.quantity < qty) return res.status(400).json({ error: `Only ${storeItem.quantity} ${storeItem.unit} available in store.` });

  storeItem.quantity -= qty;
  await storeItem.save();

  let gateItem = await InventoryItem.findOne({ gate, itemName: storeItem.name });
  if (gateItem) {
    gateItem.quantitySKU += qty;
    if (sellPrice !== undefined) gateItem.sellPrice = sellPrice;
    gateItem.costPrice = storeItem.costPrice;
    await gateItem.save();
  } else {
    gateItem = await InventoryItem.create({
      gate, itemName: storeItem.name, unit: storeItem.unit, quantitySKU: qty,
      reorderLevel: storeItem.reorderLevel, costPrice: storeItem.costPrice, sellPrice: sellPrice || 0,
    });
  }

  res.json({ storeItem, gateItem });
});

/* ---------------- Per-front inventory (direct add/edit/price/delete) ---------------- */

// GET /gate-inventory?gate=bar
router.get("/gate-inventory", async (req, res) => {
  const filter = req.query.gate ? { gate: req.query.gate } : {};
  const items = await InventoryItem.find(filter).sort({ gate: 1, itemName: 1 });
  res.json(items);
});

// POST /gate-inventory  { gate, itemName, unit, quantitySKU, reorderLevel, costPrice, sellPrice }
// Lets a supervisor add a new item straight to a front without routing it
// through the central store first (e.g. a bar-only garnish, not warehouse stock).
router.post("/gate-inventory", async (req, res) => {
  const { gate, itemName, unit, quantitySKU = 0, reorderLevel = 0, costPrice = 0, sellPrice = 0 } = req.body;
  if (!["bar", "kitchen", "housekeeping"].includes(gate)) return res.status(400).json({ error: "Invalid gate." });
  const item = await InventoryItem.create({ gate, itemName, unit, quantitySKU, reorderLevel, costPrice, sellPrice });
  res.status(201).json(item);
});

// PATCH /gate-inventory/:id  -- edit any field, including price adjustments
router.patch("/gate-inventory/:id", async (req, res) => {
  const { itemName, unit, quantitySKU, reorderLevel, costPrice, sellPrice } = req.body;
  const update = {};
  if (itemName !== undefined) update.itemName = itemName;
  if (unit !== undefined) update.unit = unit;
  if (quantitySKU !== undefined) update.quantitySKU = quantitySKU;
  if (reorderLevel !== undefined) update.reorderLevel = reorderLevel;
  if (costPrice !== undefined) update.costPrice = costPrice;
  if (sellPrice !== undefined) update.sellPrice = sellPrice;
  const item = await InventoryItem.findByIdAndUpdate(req.params.id, update, { new: true });
  if (!item) return res.status(404).json({ error: "Inventory item not found." });
  res.json(item);
});

router.delete("/gate-inventory/:id", async (req, res) => {
  const item = await InventoryItem.findByIdAndDelete(req.params.id);
  if (!item) return res.status(404).json({ error: "Inventory item not found." });
  res.json({ deleted: true });
});

/* ---------------- Staff management ---------------- */

router.get("/staff", async (req, res) => {
  const users = await User.find().select("-passwordHash").sort({ name: 1 });
  res.json(users);
});

// POST /staff  { username, name, role, assignedGates }
// Issues a temporary password and returns it ONCE in this response --
// it's not retrievable again afterward (only the hash is stored). The
// account is created with mustChangePassword: true, so the staff member
// is forced to set their own password on first sign-in.
router.post("/staff", async (req, res) => {
  const { username, name, role, assignedGates = [] } = req.body;
  const existing = await User.findOne({ username: username.toLowerCase() });
  if (existing) return res.status(400).json({ error: "That username is already taken." });

  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, 10);
  const user = await User.create({ username, passwordHash, name, role, assignedGates, mustChangePassword: true });

  res.status(201).json({ user: user.toSafeJSON(), tempPassword });
});

// PATCH /staff/:id  { name, role, assignedGates, active }
router.patch("/staff/:id", async (req, res) => {
  const { name, role, assignedGates, active } = req.body;
  const update = {};
  if (name !== undefined) update.name = name;
  if (role !== undefined) update.role = role;
  if (assignedGates !== undefined) update.assignedGates = assignedGates;
  if (active !== undefined) update.active = active;
  const user = await User.findByIdAndUpdate(req.params.id, update, { new: true });
  if (!user) return res.status(404).json({ error: "Staff member not found." });
  res.json(user.toSafeJSON());
});

// POST /staff/:id/reset-password -- issues a fresh temporary password, same
// one-time-visible pattern as account creation.
router.post("/staff/:id/reset-password", async (req, res) => {
  const tempPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, 10);
  const user = await User.findByIdAndUpdate(req.params.id, { passwordHash, mustChangePassword: true }, { new: true });
  if (!user) return res.status(404).json({ error: "Staff member not found." });
  res.json({ user: user.toSafeJSON(), tempPassword });
});

module.exports = router;
