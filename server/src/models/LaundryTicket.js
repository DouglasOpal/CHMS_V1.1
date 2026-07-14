const mongoose = require("mongoose");

const laundryItemSchema = new mongoose.Schema({ item: String, qty: Number, price: { type: Number, default: 0 } }, { _id: false });

const laundryTicketSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ["guest", "internal"], required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room" }, // null for internal linen loads
    items: [laundryItemSchema],
    status: { type: String, enum: ["received", "washing", "ready", "delivered"], default: "received" },
    // chargeAmount is derived (sum of qty*price across items) rather than entered by hand --
    // see routes/laundry.js. Kept as a stored field so it's queryable/reportable without
    // recomputing from items every time.
    chargeAmount: { type: Number, default: 0 },
    folioChargeId: { type: mongoose.Schema.Types.ObjectId },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("LaundryTicket", laundryTicketSchema);
