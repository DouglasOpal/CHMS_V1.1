const mongoose = require("mongoose");

// The folio is the running bill tied to a room/stay -- central to cross-module
// billing. Bar, kitchen, and laundry orders post charges here via postCharge()
// in utils/folio.js; Reception owns checkout and closing the folio.
const chargeSchema = new mongoose.Schema(
  {
    source: { type: String, enum: ["bar", "kitchen", "laundry", "roomcharge", "roomservice", "latecheckout", "fine", "other"], required: true },
    sourceRefId: { type: mongoose.Schema.Types.ObjectId },
    description: { type: String, required: true },
    amount: { type: Number, required: true },
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    postedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const paymentSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true },
    method: { type: String, enum: ["cash", "card", "transfer"], required: true },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    receivedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const folioSchema = new mongoose.Schema(
  {
    reservation: { type: mongoose.Schema.Types.ObjectId, ref: "Reservation", required: true },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
    charges: [chargeSchema],
    payments: [paymentSchema],
    status: { type: String, enum: ["open", "closed"], default: "open" },
  },
  { timestamps: true }
);

folioSchema.methods.balance = function balance() {
  const charged = this.charges.reduce((sum, c) => sum + c.amount, 0);
  const paid = this.payments.reduce((sum, p) => sum + p.amount, 0);
  return charged - paid;
};

module.exports = mongoose.model("Folio", folioSchema);
