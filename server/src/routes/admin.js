const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const PolicyRule = require("../models/PolicyRule");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function requireManager(req, res, next) {
  if (!["manager", "admin"].includes(req.user.role)) {
    return res.status(403).json({ error: "Manager or admin access required." });
  }
  next();
}

router.use(requireAuth, requireManager);

router.get("/users", async (req, res) => {
  const users = await User.find().select("-passwordHash");
  res.json(users);
});

// POST /users  { username, password, name, role, assignedGates }
router.post("/users", async (req, res) => {
  const { username, password, name, role, assignedGates = [] } = req.body;
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ username, passwordHash, name, role, assignedGates });
  res.status(201).json(user.toSafeJSON());
});

router.patch("/users/:id", async (req, res) => {
  const { name, role, assignedGates, active } = req.body;
  const user = await User.findByIdAndUpdate(req.params.id, { name, role, assignedGates, active }, { new: true });
  if (!user) return res.status(404).json({ error: "User not found." });
  res.json(user.toSafeJSON());
});

router.get("/policy-rules", async (req, res) => {
  const rules = await PolicyRule.find();
  res.json(rules);
});

router.patch("/policy-rules/:key", async (req, res) => {
  const rule = await PolicyRule.findOneAndUpdate(
    { key: req.params.key },
    { value: req.body.value, effectiveFrom: new Date() },
    { new: true, upsert: true }
  );
  res.json(rule);
});

module.exports = router;
