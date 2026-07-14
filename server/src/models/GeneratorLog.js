const mongoose = require("mongoose");

const generatorLogSchema = new mongoose.Schema(
  {
    date: { type: Date, default: Date.now },
    dieselPurchasedLitres: { type: Number, required: true },
    costPerLitre: { type: Number, required: true },
    runtimeHours: { type: Number, required: true },
    meterReadingStart: { type: Number },
    meterReadingEnd: { type: Number },
    loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    notes: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("GeneratorLog", generatorLogSchema);
