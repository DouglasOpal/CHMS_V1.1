const mongoose = require("mongoose");

// "supervisor" is the super-admin tier: the only role (besides "admin", kept
// for backward compatibility) that can manage inventory/pricing and staff
// accounts. Regular "manager" still handles day-to-day operations but does
// NOT get these powers -- see middleware/requireSupervisor.js.
const ROLES = [
  "bar_attendant", "front_desk", "housekeeping", "laundry",
  "kitchen", "waitstaff", "engineering", "manager", "supervisor", "admin",
];

const GATES = ["bar", "reception", "housekeeping", "laundry", "kitchen", "power"];

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true },
    role: { type: String, enum: ROLES, required: true },
    // Explicit per-user gate access, independent of role, so a manager can grant
    // one-off cover shifts without changing someone's role.
    assignedGates: [{ type: String, enum: GATES }],
    active: { type: Boolean, default: true },
    // True for accounts created/reset by a supervisor with a temporary
    // password -- forces a change-password screen on next login.
    mustChangePassword: { type: Boolean, default: true },
  },
  { timestamps: true }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id,
    username: this.username,
    name: this.name,
    role: this.role,
    assignedGates: this.assignedGates,
    active: this.active,
    mustChangePassword: this.mustChangePassword,
  };
};

module.exports = mongoose.model("User", userSchema);
module.exports.ROLES = ROLES;
module.exports.GATES = GATES;
