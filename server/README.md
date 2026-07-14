# Clear Gates Hotel — API server

Express + MongoDB (Mongoose) backend for the six sales-point modules
(Bar, Reception, Housekeeping, Laundry, Kitchen, Power/Generator),
built around one shared idea: **charges from any sales point post onto
a room's folio**, and Reception's checkout reads that live.

## Setup

```bash
npm install
cp .env.example .env      # then fill in MONGODB_URI and JWT_SECRET
npm run seed               # creates rooms, policy rules, and 7 demo users
npm run dev                # starts on http://localhost:4000
```

You need a real MongoDB instance for `MONGODB_URI` — either local
(`mongodb://localhost:27017/clear_gates_hms`) or a free Atlas cluster.
This wasn't something I could spin up inside the sandbox I built this
in (no network path to download a MongoDB binary there), so the routes
are verified by unit-testing the auth/gate-access/folio-balance logic
directly (see below) rather than a full live run — worth doing a real
end-to-end smoke test yourself once you point it at an actual database.

## Demo users (seeded, password `password123` for all)

| username   | role           | gate(s)       |
|------------|----------------|---------------|
| j.okafor   | bar_attendant  | bar           |
| f.desk     | front_desk     | reception     |
| h.keep     | housekeeping   | housekeeping  |
| l.aundry   | laundry        | laundry       |
| k.chen     | kitchen        | kitchen       |
| e.eng      | engineering    | power         |
| manager    | manager        | all gates     |

## Auth flow

`POST /api/auth/login` `{ username, password }` → returns a JWT containing
`role` and `assignedGates` (managers/admins get every gate regardless of
what's stored). Every other route requires `Authorization: Bearer <token>`
and is additionally gated by `requireGate("<gate>")` middleware, so a
403 comes back if the token's `assignedGates` doesn't include that route's gate.

## The cross-module billing flow

`src/utils/folio.js` exports one function, `postCharge`, called by:
- `routes/posFactory.js` (shared by Bar and Kitchen) when `paymentMethod === "room_charge"`
- `routes/laundry.js` when a guest ticket has a `chargeAmount`

It pushes a charge onto the room's **open** folio and returns the charge's
`_id`, which the calling order/ticket stores as `folioChargeId` — traceable
back and forth between the order and the bill, per the design doc.

Reception's `POST /checkout/:reservationId` applies the late-checkout
policy rule automatically, then blocks the checkout if `folio.balance() > 0`.

## Route map

```
/api/auth        login, clock-in, clock-out
/api/reception    rooms, reservations, checkin, folios/:roomId (+payments), checkout
/api/bar          inventory, orders
/api/kitchen      inventory, orders
/api/housekeeping tasks, rooms/:roomId/mark-clean, inventory
/api/laundry      tickets
/api/power        generator-logs
/api/admin        users, policy-rules   (manager/admin only)
```

## What's verified vs. what isn't

Verified without a live database (`node -e` scripts, see project notes):
JWT sign/verify round-trip through `requireAuth`, `requireGate` allowing
an assigned gate and 403-blocking an unassigned one, and `Folio.balance()`
arithmetic. Model schemas and all route files were also require-checked
for syntax/load errors.

Not yet verified: an actual round trip against a live MongoDB (connection,
persistence, real HTTP requests through Express). Recommend running
`npm run seed` against a real database and manually exercising the login →
kitchen order (room_charge) → reception folio → checkout sequence once,
the same loop that's already proven to work in the frontend prototype.
