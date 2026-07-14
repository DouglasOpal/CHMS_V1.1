const mongoose = require("mongoose");

// A billing entity for corporate bookings -- one company can have many
// reservations (single or multiple rooms) grouped under one bookingGroupId
// so a single combined payment advice can be printed for the whole stay.
const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    contactPerson: { type: String },
    phone: { type: String },
    email: { type: String },
    billingAddress: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Company", companySchema);
