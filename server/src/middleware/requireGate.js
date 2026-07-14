// Enforces the same rule the UI reflects visually: a user can only act on a
// gate that's in their assignedGates list (managers/admins are granted every
// gate at login time -- see routes/auth.js).
function requireGate(gate) {
  return function (req, res, next) {
    const assigned = req.user?.assignedGates || [];
    if (!assigned.includes(gate)) {
      return res.status(403).json({ error: `You're not assigned to the ${gate} gate.` });
    }
    next();
  };
}

module.exports = { requireGate };
