const mongoose = require("mongoose");

const inventoryItemSchema = new mongoose.Schema(
  {
    gate: { type: String, enum: ["bar", "kitchen", "housekeeping"], required: true },
    itemName: { type: String, required: true },
    unit: { type: String, default: "unit" },
    quantitySKU: { type: Number, default: 0 },
    reorderLevel: { type: Number, default: 0 },
    costPrice: { type: Number },
    sellPrice: { type: Number },
  },
  { timestamps: true }
);

module.exports = mongoose.model("InventoryItem", inventoryItemSchema);
