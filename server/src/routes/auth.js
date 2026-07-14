const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Shift = require("../models/Shift");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// POST /api/auth/login  { username, password }
router.post("/login", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: "Username and password are required." });

  const user = await User.findOne({ username: username.toLowerCase(), active: true });
  if (!user) return res.status(401).json({ error: "Incorrect username or password." });

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: "Incorrect username or password." });

  // Managers/supervisors/admins see every gate unlocked; everyone else gets
  // exactly what's on their assignedGates list.
  const allGates = ["bar", "reception", "housekeeping", "laundry", "kitchen", "power"];
  const effectiveGates = ["manager", "supervisor", "admin"].includes(user.role) ? allGates : user.assignedGates;

  const token = jwt.sign(
    { id: user._id, username: user.username, name: user.name, role: user.role, assignedGates: effectiveGates },
    process.env.JWT_SECRET,
    { expiresIn: "12h" }
  );

  res.json({ token, user: user.toSafeJSON(), effectiveGates, mustChangePassword: user.mustChangePassword });
});

// POST /api/auth/change-password  { currentPassword, newPassword }
// Self-service password change -- required before a supervisor-issued
// temporary password can be used to do anything else meaningful, but also
// available any time a signed-in user wants to change their own password.
router.post("/change-password", requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: "New password must be at least 6 characters." });
  }
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "User not found." });

  const ok = await bcrypt.compare(currentPassword || "", user.passwordHash);
  if (!ok) return res.status(401).json({ error: "Current password is incorrect." });

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  user.mustChangePassword = false;
  await user.save();

  res.json({ success: true });
});

// GET /api/auth/me -- current signed-in user's own account details
router.get("/me", requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: "User not found." });
  res.json(user.toSafeJSON());
});

// PATCH /api/auth/me  { username?, name? }
// Self-service update of one's own login username / display name --
// distinct from change-password above, and from the supervisor-only
// staff management endpoints (this only ever touches the signed-in
// user's own account, regardless of role).
router.patch("/me", requireAuth, async (req, res) => {
  const { username, name } = req.body;
  const update = {};
  if (name !== undefined) update.name = name;
  if (username !== undefined) {
    const existing = await User.findOne({ username: username.toLowerCase(), _id: { $ne: req.user.id } });
    if (existing) return res.status(400).json({ error: "That username is already taken." });
    update.username = username.toLowerCase();
  }
  const user = await User.findByIdAndUpdate(req.user.id, update, { new: true });
  if (!user) return res.status(404).json({ error: "User not found." });
  res.json(user.toSafeJSON());
});

// POST /api/auth/clock-in  { gate, openingFloat }  -- opens a shift for the signed-in user
router.post("/clock-in", requireAuth, async (req, res) => {
  const { gate, openingFloat = 0 } = req.body;
  if (!req.user.assignedGates.includes(gate)) {
    return res.status(403).json({ error: `You're not assigned to the ${gate} gate.` });
  }
  const shift = await Shift.create({ user: req.user.id, gate, openingFloat });
  res.status(201).json(shift);
});

// POST /api/auth/clock-out/:shiftId  { closingFloat }
router.post("/clock-out/:shiftId", requireAuth, async (req, res) => {
  const shift = await Shift.findOneAndUpdate(
    { _id: req.params.shiftId, user: req.user.id, status: "open" },
    { status: "closed", closedAt: new Date(), closingFloat: req.body.closingFloat },
    { new: true }
  );
  if (!shift) return res.status(404).json({ error: "Open shift not found." });
  res.json(shift);
});

module.exports = router;
