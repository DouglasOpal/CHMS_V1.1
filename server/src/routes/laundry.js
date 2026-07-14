const express = require("express");
const LaundryTicket = require("../models/LaundryTicket");
const { requireAuth } = require("../middleware/auth");
const { requireGate } = require("../middleware/requireGate");
const { postCharge } = require("../utils/folio");

const router = express.Router();
router.use(requireAuth, requireGate("laundry"));

router.get("/tickets", async (req, res) => {
  const tickets = await LaundryTicket.find().populate("room").populate("createdBy", "name").populate("lastUpdatedBy", "name").sort({ createdAt: -1 });
  res.json(tickets);
});

// POST /tickets  { kind, roomId?, items: [{item, qty, price}] }
// chargeAmount is no longer accepted directly -- it's derived from the
// itemized lines (qty * price per line), same pattern as Bar/Kitchen POS,
// so the ticket total always matches what's actually itemized.
router.post("/tickets", async (req, res) => {
  const { kind, roomId, items } = req.body;
  if (!items?.length) return res.status(400).json({ error: "Ticket must include at least one item." });

  const normalizedItems = items.map((i) => ({ item: i.item, qty: Number(i.qty) || 0, price: Number(i.price) || 0 }));
  const total = normalizedItems.reduce((s, i) => s + i.qty * i.price, 0);
  const chargeAmount = kind === "guest" ? total : 0;

  const ticket = await LaundryTicket.create({
    kind, room: kind === "guest" ? roomId : null, items: normalizedItems, chargeAmount, createdBy: req.user.id,
  });

  if (kind === "guest" && roomId && chargeAmount > 0) {
    try {
      const folioChargeId = await postCharge({
        roomId, source: "laundry",
        description: `Laundry — ${normalizedItems.map((i) => `${i.qty}x ${i.item}`).join(", ")}`,
        amount: chargeAmount, postedBy: req.user.id,
      });
      ticket.folioChargeId = folioChargeId;
      await ticket.save();
    } catch (err) {
      return res.status(400).json({ error: err.message, ticket });
    }
  }

  res.status(201).json(ticket);
});

// PATCH /tickets/:id  { status }  -- received -> washing -> ready -> delivered
router.patch("/tickets/:id", async (req, res) => {
  const ticket = await LaundryTicket.findByIdAndUpdate(req.params.id, { status: req.body.status, lastUpdatedBy: req.user.id }, { new: true });
  if (!ticket) return res.status(404).json({ error: "Ticket not found." });
  res.json(ticket);
});

module.exports = router;
