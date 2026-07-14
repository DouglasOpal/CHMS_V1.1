const mongoose = require("mongoose");

// Configurable business rules -- pulled from the hotel's actual published
// policies, so Reception never has to calculate these by hand.
const policyRuleSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      enum: [
        "late_checkout_fee_per_hour",
        "cancellation_surcharge_pct",
        "no_show_fee",
        "smoking_fine",
        "room_service_charge",
      ],
      required: true,
      unique: true,
    },
    value: { type: Number, required: true },
    effectiveFrom: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PolicyRule", policyRuleSchema);
