const mongoose = require("mongoose");

const reservationSchema = new mongoose.Schema(
  {
    guestName: { type: String, required: true },
    guestPhone: { type: String },
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
    checkIn: { type: Date, required: true },
    checkOut: { type: Date, required: true },
    actualCheckIn: { type: Date },
    actualCheckOut: { type: Date },
    rateAgreed: { type: Number, required: true },
    status: {
      type: String,
      enum: ["booked", "checked_in", "checked_out", "cancelled"],
      default: "booked",
    },
    // Individual guest bookings vs. corporate bookings (which can span
    // multiple rooms under one company, billed together, and carry a
    // no-show fee if never checked in).
    reservationType: { type: String, enum: ["individual", "company"], default: "individual" },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company" },
    // Shared across every room in the same company booking so they can be
    // checked in/out and billed together with one combined payment advice.
    bookingGroupId: { type: String },
    noShow: { type: Boolean, default: false },
    noShowFeeCharged: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    checkedOutBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    notes: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Reservation", reservationSchema);
