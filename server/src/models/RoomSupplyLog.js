const mongoose = require("mongoose");

// A record of complimentary room accessories/amenities restocked in a
// specific room on a specific day (bottled water, toiletries, slippers,
// etc.) -- these are complimentary to the guest (no charge), but still
// need to be tracked as inventory movement and as a "who restocked what,
// when" record for housekeeping accountability.
const supplyLineSchema = new mongoose.Schema({ itemName: String, qty: Number }, { _id: false });

const roomSupplyLogSchema = new mongoose.Schema(
  {
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
    items: [supplyLineSchema],
    loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("RoomSupplyLog", roomSupplyLogSchema);
