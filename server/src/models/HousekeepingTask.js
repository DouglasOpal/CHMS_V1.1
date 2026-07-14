const mongoose = require("mongoose");

const housekeepingTaskSchema = new mongoose.Schema(
  {
    room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
    type: { type: String, enum: ["cleaning", "daily_cleaning", "turndown", "maintenance"], required: true },
    // For daily_cleaning tasks: which calendar day this cleaning is for, so
    // "generate today's cleaning" is idempotent (won't duplicate a task
    // that already exists for the same room + day).
    dueDate: { type: Date },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    status: { type: String, enum: ["pending", "in_progress", "done"], default: "pending" },
    reportedIssue: { type: String },
    // Who filed a maintenance request -- distinct from resolvedBy, so a
    // maintenance record shows both who reported the issue and who fixed it.
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    resolvedAt: { type: Date },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HousekeepingTask", housekeepingTaskSchema);
