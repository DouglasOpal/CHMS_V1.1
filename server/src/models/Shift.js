const mongoose = require("mongoose");
const { GATES } = require("./User");

const shiftSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    gate: { type: String, enum: GATES, required: true },
    openedAt: { type: Date, default: Date.now },
    closedAt: { type: Date },
    openingFloat: { type: Number, default: 0 },
    closingFloat: { type: Number },
    status: { type: String, enum: ["open", "closed"], default: "open" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Shift", shiftSchema);
