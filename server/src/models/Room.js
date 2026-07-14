const mongoose = require("mongoose");

const roomSchema = new mongoose.Schema(
  {
    roomNumber: { type: Number, required: true, unique: true },
    type: {
      type: String,
      enum: ["Deluxe", "Executive", "Executive Deluxe", "Super Deluxe"],
      required: true,
    },
    rate: { type: Number, required: true },
    status: {
      type: String,
      enum: ["vacant_clean", "vacant_dirty", "occupied", "maintenance", "out_of_order"],
      default: "vacant_clean",
    },
    lastCleanedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    lastCleanedAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Room", roomSchema);
