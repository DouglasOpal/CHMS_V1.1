const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema(
  { itemId: { type: mongoose.Schema.Types.ObjectId, ref: "InventoryItem" }, name: String, qty: Number, price: Number },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    gate: { type: String, enum: ["bar", "kitchen"], required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room" }, // null if walk-in / cash sale
    items: [orderItemSchema],
    total: { type: Number, required: true },
    paymentMethod: { type: String, enum: ["cash", "card", "room_charge"], required: true },
    folioChargeId: { type: mongoose.Schema.Types.ObjectId }, // traceable back to the folio charge, if any
    roomService: { type: Boolean, default: false }, // delivered to the room -- room_service_charge was also posted to the folio
    servedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);
