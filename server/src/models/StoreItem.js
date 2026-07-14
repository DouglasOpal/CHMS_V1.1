const mongoose = require("mongoose");

// Central warehouse stock -- the "store" that supplies Bar, Kitchen, and
// Housekeeping. Supervisor adds/edits items and stock levels here, then
// transfers quantities out to a specific front (see routes/supervisor.js),
// which creates/tops-up that front's own InventoryItem record.
const storeItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    unit: { type: String, default: "unit" },
    quantity: { type: Number, default: 0 },
    costPrice: { type: Number, default: 0 },
    reorderLevel: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("StoreItem", storeItemSchema);
