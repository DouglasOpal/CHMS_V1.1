const express = require("express");
const GeneratorLog = require("../models/GeneratorLog");
const { requireAuth } = require("../middleware/auth");
const { requireGate } = require("../middleware/requireGate");

const router = express.Router();
router.use(requireAuth, requireGate("power"));

router.get("/generator-logs", async (req, res) => {
  const logs = await GeneratorLog.find().sort({ date: -1 }).limit(100).populate("loggedBy", "name");
  res.json(logs);
});

// POST /generator-logs { dieselPurchasedLitres, costPerLitre, runtimeHours, meterReadingStart?, meterReadingEnd?, notes? }
router.post("/generator-logs", async (req, res) => {
  const log = await GeneratorLog.create({ ...req.body, loggedBy: req.user.id });
  res.status(201).json(log);
});

module.exports = router;
