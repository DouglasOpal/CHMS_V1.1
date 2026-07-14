// Full reset + fresh baseline for a new deployment.
//
// This WIPES every collection (rooms, reservations, folios, orders,
// laundry tickets, housekeeping tasks, generator logs, shifts, companies,
// room supply logs, inventory, store stock, users, policy rules) and
// re-seeds only what a brand-new hotel install actually needs to start
// taking real input: real room types/rates, real policy values, a
// starter inventory catalog, and exactly ONE login -- the supervisor
// account. Every other staff account should be created by that
// supervisor through the Staff screen from here on, not seeded as demo
// data alongside real operations.
//
// Run with: npm run seed  (or: npm run reset -- same script)
require("dotenv").config();
const bcrypt = require("bcryptjs");
const { connectDB } = require("./config/db");
const mongoose = require("mongoose");

const Room = require("./models/Room");
const PolicyRule = require("./models/PolicyRule");
const User = require("./models/User");
const InventoryItem = require("./models/InventoryItem");
const StoreItem = require("./models/StoreItem");
const Reservation = require("./models/Reservation");
const Folio = require("./models/Folio");
const Order = require("./models/Order");
const LaundryTicket = require("./models/LaundryTicket");
const HousekeepingTask = require("./models/HousekeepingTask");
const GeneratorLog = require("./models/GeneratorLog");
const Shift = require("./models/Shift");
const Company = require("./models/Company");
const RoomSupplyLog = require("./models/RoomSupplyLog");

const ROOM_TYPES = [
  { type: "Deluxe", rate: 20000 },
  { type: "Executive", rate: 24000 },
  { type: "Executive Deluxe", rate: 27000 },
  { type: "Super Deluxe", rate: 30000 },
];

const POLICY_RULES = [
  { key: "late_checkout_fee_per_hour", value: 5000 },
  { key: "cancellation_surcharge_pct", value: 30 },
  { key: "no_show_fee", value: 100 }, // percent of first night's rate -- COMPANY bookings only, see routes/reception.js
  { key: "smoking_fine", value: 25000 },
  { key: "room_service_charge", value: 300 }, // flat fee added when Bar/Kitchen orders are marked "room service" delivery
];

const BAR_INVENTORY = [
  { itemName: "Hennessy (shot)", unit: "shot", quantitySKU: 40, reorderLevel: 10, costPrice: 2000, sellPrice: 3500 },
  { itemName: "Black Label (shot)", unit: "shot", quantitySKU: 40, reorderLevel: 10, costPrice: 1700, sellPrice: 3000 },
  { itemName: "Trophy (bottle)", unit: "bottle", quantitySKU: 60, reorderLevel: 15, costPrice: 500, sellPrice: 1000 },
  { itemName: "Smirnoff Ice", unit: "bottle", quantitySKU: 50, reorderLevel: 15, costPrice: 800, sellPrice: 1500 },
  { itemName: "Chapman", unit: "glass", quantitySKU: 100, reorderLevel: 20, costPrice: 900, sellPrice: 2000 },
  { itemName: "Bottled water", unit: "bottle", quantitySKU: 100, reorderLevel: 30, costPrice: 200, sellPrice: 500 },
];

const KITCHEN_INVENTORY = [
  { itemName: "Jollof rice & chicken", unit: "plate", quantitySKU: 30, reorderLevel: 10, costPrice: 2200, sellPrice: 4500 },
  { itemName: "Egusi soup & poundo", unit: "plate", quantitySKU: 30, reorderLevel: 10, costPrice: 2500, sellPrice: 5000 },
  { itemName: "Pepper soup (fish)", unit: "plate", quantitySKU: 25, reorderLevel: 10, costPrice: 2000, sellPrice: 4000 },
  { itemName: "Fried rice & turkey", unit: "plate", quantitySKU: 25, reorderLevel: 10, costPrice: 2700, sellPrice: 5500 },
  { itemName: "Suya platter", unit: "plate", quantitySKU: 20, reorderLevel: 8, costPrice: 1800, sellPrice: 3500 },
];

// Complimentary room accessories -- no charge to the guest (sellPrice: 0),
// but still tracked as inventory so restocking depletes real stock.
const HOUSEKEEPING_INVENTORY = [
  { itemName: "Bottled water (complimentary)", unit: "bottle", quantitySKU: 200, reorderLevel: 50, costPrice: 150, sellPrice: 0 },
  { itemName: "Soap", unit: "piece", quantitySKU: 200, reorderLevel: 50, costPrice: 100, sellPrice: 0 },
  { itemName: "Shampoo sachet", unit: "piece", quantitySKU: 200, reorderLevel: 50, costPrice: 80, sellPrice: 0 },
  { itemName: "Toothpaste kit", unit: "piece", quantitySKU: 150, reorderLevel: 30, costPrice: 120, sellPrice: 0 },
  { itemName: "Slippers (pair)", unit: "pair", quantitySKU: 150, reorderLevel: 30, costPrice: 300, sellPrice: 0 },
  { itemName: "Towels", unit: "piece", quantitySKU: 150, reorderLevel: 40, costPrice: 1500, sellPrice: 0 },
  { itemName: "Bedsheets (queen)", unit: "piece", quantitySKU: 80, reorderLevel: 20, costPrice: 4500, sellPrice: 0 },
];

const STORE_ITEMS = [
  { name: "Hennessy (shot)", unit: "shot", quantity: 200, costPrice: 2000, reorderLevel: 40 },
  { name: "Trophy (bottle)", unit: "bottle", quantity: 300, costPrice: 500, reorderLevel: 60 },
  { name: "Bedsheets (queen)", unit: "piece", quantity: 80, costPrice: 4500, reorderLevel: 20 },
  { name: "Towels", unit: "piece", quantity: 150, costPrice: 1500, reorderLevel: 40 },
  { name: "Bottled water (complimentary)", unit: "bottle", quantity: 300, costPrice: 150, reorderLevel: 60 },
  { name: "Soap", unit: "piece", quantity: 300, costPrice: 100, reorderLevel: 60 },
];

// The ONE defined login for a fresh install. Documented in README --
// mustChangePassword forces this to be changed immediately on first sign-in
// (see the "options to change login details" requirement).
const SUPERVISOR_ACCOUNT = {
  username: "supervisor",
  name: "Hotel Supervisor",
  role: "supervisor",
  assignedGates: [], // supervisors get every gate unlocked at login regardless -- see routes/auth.js
  password: "ChangeMe@2026",
};

async function seed() {
  await connectDB();

  console.log("[reset] clearing all collections...");
  await Promise.all([
    Room.deleteMany({}), Reservation.deleteMany({}), Folio.deleteMany({}), Order.deleteMany({}),
    LaundryTicket.deleteMany({}), HousekeepingTask.deleteMany({}), GeneratorLog.deleteMany({}),
    Shift.deleteMany({}), Company.deleteMany({}), RoomSupplyLog.deleteMany({}),
    InventoryItem.deleteMany({}), StoreItem.deleteMany({}), PolicyRule.deleteMany({}), User.deleteMany({}),
  ]);
  console.log("[reset] all collections cleared");

  let n = 101;
  const rooms = [];
  ROOM_TYPES.forEach((rt, i) => {
    for (let j = 0; j < 3; j++) rooms.push({ roomNumber: n + i * 10 + j, type: rt.type, rate: rt.rate });
  });
  await Room.insertMany(rooms);
  console.log(`[seed] created ${rooms.length} rooms`);

  await PolicyRule.insertMany(POLICY_RULES);
  console.log(`[seed] created ${POLICY_RULES.length} policy rules`);

  await InventoryItem.insertMany([
    ...BAR_INVENTORY.map((i) => ({ ...i, gate: "bar" })),
    ...KITCHEN_INVENTORY.map((i) => ({ ...i, gate: "kitchen" })),
    ...HOUSEKEEPING_INVENTORY.map((i) => ({ ...i, gate: "housekeeping" })),
  ]);
  console.log(`[seed] seeded ${BAR_INVENTORY.length} bar items, ${KITCHEN_INVENTORY.length} kitchen items, ${HOUSEKEEPING_INVENTORY.length} housekeeping accessory items`);

  await StoreItem.insertMany(STORE_ITEMS);
  console.log(`[seed] seeded ${STORE_ITEMS.length} central store items`);

  const passwordHash = await bcrypt.hash(SUPERVISOR_ACCOUNT.password, 10);
  await User.create({
    username: SUPERVISOR_ACCOUNT.username, name: SUPERVISOR_ACCOUNT.name, role: SUPERVISOR_ACCOUNT.role,
    assignedGates: SUPERVISOR_ACCOUNT.assignedGates, passwordHash, mustChangePassword: true,
  });
  console.log(`[seed] created supervisor login -- username: "${SUPERVISOR_ACCOUNT.username}", temporary password: "${SUPERVISOR_ACCOUNT.password}" (must be changed on first sign-in)`);
  console.log("[seed] all other staff accounts should now be created via the Staff screen, signed in as this supervisor.");

  await mongoose.disconnect();
  console.log("[reset] done");
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
