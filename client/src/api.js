// Thin fetch wrapper around the real Express API. Uses a relative "/api"
// base -- in dev, Vite's proxy (see vite.config.js) forwards that to
// localhost:4000; in production the Express server serves this app's built
// files itself, so "/api" is already same-origin. No CORS, no hardcoded host.
const BASE = "/api";

function getToken() {
  return localStorage.getItem("cg_token");
}

async function request(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try { data = await res.json(); } catch { /* empty body is fine */ }

  if (!res.ok) {
    if (res.status === 401) {
      localStorage.removeItem("cg_token");
      localStorage.removeItem("cg_user");
    }
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function requestBlob(path) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(BASE + path, { headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try { const data = await res.json(); message = data?.error || message; } catch { /* body wasn't JSON */ }
    throw new Error(message);
  }
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename="(.+)"/);
  return { blob, filename: match ? match[1] : "download.csv" };
}

export const api = {
  // auth
  login: (username, password) => request("/auth/login", { method: "POST", body: { username, password } }),
  changePassword: (currentPassword, newPassword) => request("/auth/change-password", { method: "POST", body: { currentPassword, newPassword } }),
  getMe: () => request("/auth/me"),
  updateMe: (payload) => request("/auth/me", { method: "PATCH", body: payload }),

  // reception
  getRooms: () => request("/reception/rooms"),
  getReservations: (status) => request(`/reception/reservations${status ? `?status=${status}` : ""}`),
  createReservation: (payload) => request("/reception/reservations", { method: "POST", body: payload }),
  checkIn: (reservationId) => request(`/reception/checkin/${reservationId}`, { method: "POST" }),
  extendStay: (reservationId, additionalNights) => request(`/reception/extend/${reservationId}`, { method: "POST", body: { additionalNights } }),
  getFolio: (roomId) => request(`/reception/folios/${roomId}`),
  getFolioByReservation: (reservationId) => request(`/reception/folios/reservation/${reservationId}`),
  addPayment: (roomId, payload) => request(`/reception/folios/${roomId}/payments`, { method: "POST", body: payload }),
  checkOut: (reservationId) => request(`/reception/checkout/${reservationId}`, { method: "POST" }),
  noShow: (reservationId) => request(`/reception/no-show/${reservationId}`, { method: "POST" }),

  // reception -- companies & group (multi-room) bookings
  getCompanies: () => request("/reception/companies"),
  createCompany: (payload) => request("/reception/companies", { method: "POST", body: payload }),
  createCompanyGroupBooking: (payload) => request("/reception/reservations/company-group", { method: "POST", body: payload }),
  getBookingGroup: (bookingGroupId) => request(`/reception/reservations/group/${bookingGroupId}`),
  checkInGroup: (bookingGroupId) => request(`/reception/checkin-group/${bookingGroupId}`, { method: "POST" }),
  checkOutGroup: (bookingGroupId) => request(`/reception/checkout-group/${bookingGroupId}`, { method: "POST" }),

  // bar / kitchen (shared shape)
  getOrders: (gate) => request(`/${gate}/orders`),
  createOrder: (gate, payload) => request(`/${gate}/orders`, { method: "POST", body: payload }),
  getGateMenu: (gate) => request(`/${gate}/inventory`),

  // housekeeping
  getTasks: (type) => request(`/housekeeping/tasks${type ? `?type=${type}` : ""}`),
  createTask: (payload) => request("/housekeeping/tasks", { method: "POST", body: payload }),
  updateTask: (id, status) => request(`/housekeeping/tasks/${id}`, { method: "PATCH", body: { status } }),
  markRoomClean: (roomId) => request(`/housekeeping/rooms/${roomId}/mark-clean`, { method: "POST" }),
  generateDailyCleaning: () => request("/housekeeping/daily-cleaning/generate", { method: "POST" }),
  getDailyCleaningToday: () => request("/housekeeping/daily-cleaning/today"),
  getRoomSupplies: (roomId) => request(`/housekeeping/room-supplies${roomId ? `?roomId=${roomId}` : ""}`),
  logRoomSupplies: (payload) => request("/housekeeping/room-supplies", { method: "POST", body: payload }),

  // laundry
  getTickets: () => request("/laundry/tickets"),
  createTicket: (payload) => request("/laundry/tickets", { method: "POST", body: payload }),
  updateTicket: (id, status) => request(`/laundry/tickets/${id}`, { method: "PATCH", body: { status } }),

  // power
  getGeneratorLogs: () => request("/power/generator-logs"),
  createGeneratorLog: (payload) => request("/power/generator-logs", { method: "POST", body: payload }),

  // analytics
  getAnalyticsSummary: () => request("/analytics/summary"),
  getDailyRevenue: (date) => request(`/analytics/daily-revenue${date ? `?date=${date}` : ""}`),
  downloadDailyRevenueCsv: (date) => requestBlob(`/analytics/daily-revenue/csv${date ? `?date=${date}` : ""}`),
  getSalesSummary: () => request("/analytics/sales-summary"),
  getSalesRange: (start, end, groupBy) => request(`/analytics/sales-range?start=${start}&end=${end}&groupBy=${groupBy}`),
  downloadSalesRangeCsv: (start, end, groupBy) => requestBlob(`/analytics/sales-range/csv?start=${start}&end=${end}&groupBy=${groupBy}`),

  // supervisor -- inventory (store + fronts) and staff management
  getStoreItems: () => request("/supervisor/store"),
  createStoreItem: (payload) => request("/supervisor/store", { method: "POST", body: payload }),
  updateStoreItem: (id, payload) => request(`/supervisor/store/${id}`, { method: "PATCH", body: payload }),
  deleteStoreItem: (id) => request(`/supervisor/store/${id}`, { method: "DELETE" }),
  transferStock: (id, payload) => request(`/supervisor/store/${id}/transfer`, { method: "POST", body: payload }),

  getAllGateInventory: (gate) => request(`/supervisor/gate-inventory${gate ? `?gate=${gate}` : ""}`),
  createGateItem: (payload) => request("/supervisor/gate-inventory", { method: "POST", body: payload }),
  updateGateItem: (id, payload) => request(`/supervisor/gate-inventory/${id}`, { method: "PATCH", body: payload }),
  deleteGateItem: (id) => request(`/supervisor/gate-inventory/${id}`, { method: "DELETE" }),

  getStaff: () => request("/supervisor/staff"),
  createStaff: (payload) => request("/supervisor/staff", { method: "POST", body: payload }),
  updateStaff: (id, payload) => request(`/supervisor/staff/${id}`, { method: "PATCH", body: payload }),
  resetStaffPassword: (id) => request(`/supervisor/staff/${id}/reset-password`, { method: "POST" }),
};

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function saveSession(token, user) {
  localStorage.setItem("cg_token", token);
  localStorage.setItem("cg_user", JSON.stringify(user));
}
export function loadSession() {
  const token = localStorage.getItem("cg_token");
  const user = localStorage.getItem("cg_user");
  return token && user ? { token, user: JSON.parse(user) } : null;
}
export function clearSession() {
  localStorage.removeItem("cg_token");
  localStorage.removeItem("cg_user");
}
