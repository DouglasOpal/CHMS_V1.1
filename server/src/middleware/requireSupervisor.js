// Gates inventory management, pricing, and staff account administration to
// the supervisor tier. Deliberately NOT the same check as "manager or admin"
// used elsewhere (see routes/admin.js) -- a plain manager runs day-to-day
// operations but should not be able to restructure inventory/pricing or
// create staff accounts. "admin" is kept alongside "supervisor" so existing
// seeded/admin accounts aren't locked out.
function requireSupervisor(req, res, next) {
  if (!["supervisor", "admin"].includes(req.user.role)) {
    return res.status(403).json({ error: "Supervisor access required." });
  }
  next();
}

module.exports = { requireSupervisor };
