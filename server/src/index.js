require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const { connectDB } = require("./config/db");

const authRoutes = require("./routes/auth");
const receptionRoutes = require("./routes/reception");
const barRoutes = require("./routes/bar");
const kitchenRoutes = require("./routes/kitchen");
const housekeepingRoutes = require("./routes/housekeeping");
const laundryRoutes = require("./routes/laundry");
const powerRoutes = require("./routes/power");
const adminRoutes = require("./routes/admin");
const analyticsRoutes = require("./routes/analytics");
const supervisorRoutes = require("./routes/supervisor");

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/auth", authRoutes);
app.use("/api/reception", receptionRoutes);
app.use("/api/bar", barRoutes);
app.use("/api/kitchen", kitchenRoutes);
app.use("/api/housekeeping", housekeepingRoutes);
app.use("/api/laundry", laundryRoutes);
app.use("/api/power", powerRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/supervisor", supervisorRoutes);

// Serve the built React app (client/dist -> copied here by `npm run build`
// at the repo root). This is what makes http://localhost:4000/ show the
// app itself instead of "Cannot GET /" -- previously nothing was registered
// for that path. In dev, run the client separately with `npm run dev` in
// client/ (Vite on :5173, proxying /api to this server) instead.
const clientDist = path.join(__dirname, "..", "public");
app.use(express.static(clientDist));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(clientDist, "index.html"), (err) => {
    if (err) res.status(404).send("Client build not found — run `npm run build` at the repo root first, or use the client's own dev server on :5173.");
  });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server." });
});

const PORT = process.env.PORT || 4000;

connectDB()
  .then(() => app.listen(PORT, () => console.log(`[server] listening on port ${PORT}`)))
  .catch((err) => {
    console.error("[server] failed to connect to MongoDB:", err.message);
    process.exit(1);
  });
