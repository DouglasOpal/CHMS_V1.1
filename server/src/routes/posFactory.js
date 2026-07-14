const express = require("express");
const InventoryItem = require("../models/InventoryItem");
const Order = require("../models/Order");
const PolicyRule = require("../models/PolicyRule");
const { requireAuth } = require("../middleware/auth");
const { requireGate } = require("../middleware/requireGate");
const { postCharge } = require("../utils/folio");

// Bar and Kitchen are the same shape of sales point (menu -> cart -> checkout,
// optionally posting to a room folio) so both routers are built from this
// one factory instead of duplicating the logic.
function buildPosRouter(gate) {
  const router = express.Router();
  router.use(requireAuth, requireGate(gate));

  router.get("/inventory", async (req, res) => {
    const items = await InventoryItem.find({ gate });
    res.json(items);
  });

  router.get("/orders", async (req, res) => {
    const orders = await Order.find({ gate }).sort({ createdAt: -1 }).limit(100).populate("servedBy", "name").populate("room", "roomNumber");
    res.json(orders);
  });

  // POST /orders  { items: [{itemId, name, qty, price}], total, paymentMethod, roomId?, roomService? }
  // roomService: true means this is being physically delivered to the room
  // (not the guest ordering at the bar/restaurant in person) -- adds the
  // flat room_service_charge policy fee as its own folio line, separate
  // from the order total itself.
  router.post("/orders", async (req, res) => {
    const { items, total, paymentMethod, roomId, roomService } = req.body;
    if (!items?.length) return res.status(400).json({ error: "Order must include at least one item." });

    const order = await Order.create({ gate, room: roomId || null, items, total, paymentMethod, servedBy: req.user.id });

    if (paymentMethod === "room_charge") {
      if (!roomId) return res.status(400).json({ error: "roomId is required when charging to a room." });
      try {
        const folioChargeId = await postCharge({
          roomId, source: gate, description: `${gate} order (${items.length} item${items.length > 1 ? "s" : ""})`,
          amount: total, postedBy: req.user.id,
        });
        order.folioChargeId = folioChargeId;

        if (roomService) {
          const rule = await PolicyRule.findOne({ key: "room_service_charge" });
          if (rule && rule.value > 0) {
            await postCharge({
              roomId, source: "roomservice", description: "Room service delivery charge",
              amount: rule.value, postedBy: req.user.id,
            });
            order.roomService = true;
          }
        }
        await order.save();
      } catch (err) {
        return res.status(400).json({ error: err.message, order });
      }
    }

    // Best-effort stock depletion -- doesn't block the sale if an item isn't tracked in inventory.
    for (const line of items) {
      if (line.itemId) {
        await InventoryItem.findByIdAndUpdate(line.itemId, { $inc: { quantitySKU: -line.qty } });
      }
    }

    res.status(201).json(order);
  });

  return router;
}

module.exports = { buildPosRouter };
