const Folio = require("../models/Folio");

/**
 * Posts a charge from any sales point (bar/kitchen/laundry/etc.) onto a
 * room's OPEN folio. This is the one function every gate calls when a guest
 * charges something to their room -- it's what makes Reception's checkout
 * screen show a live, itemized bill without any manual reconciliation.
 *
 * Returns the created charge's _id so the calling order/ticket can store a
 * folioChargeId back-reference (traceable both ways, per the design doc).
 */
async function postCharge({ roomId, source, description, amount, postedBy }) {
  const folio = await Folio.findOne({ room: roomId, status: "open" });
  if (!folio) {
    throw new Error("No open folio for this room. Is the guest checked in?");
  }
  folio.charges.push({ source, description, amount, postedBy });
  await folio.save();
  return folio.charges[folio.charges.length - 1]._id;
}

module.exports = { postCharge };
