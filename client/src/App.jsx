import React, { useState, useEffect, useCallback } from "react";
import {
  Wine, DoorOpen, BedDouble, Shirt, UtensilsCrossed, Zap, Lock, LogOut,
  Plus, Trash2, CheckCircle2, AlertTriangle, LayoutGrid, Search, ChevronDown, Printer,
  Package, Users, ArrowRightLeft, KeyRound, Pencil, Download,
  Settings, Building2, Wrench, Droplet, CalendarCheck2, XCircle
} from "lucide-react";
import { api, saveSession, loadSession, clearSession, downloadBlob } from "./api.js";
import { printReceipt } from "./receipt.js";

const C = {
  bg: "#F7F8FA", sidebar: "#111827", sidebarMuted: "#8B93A7",
  accent: "#4F46E5", accentSoft: "#EEF2FF", text: "#111827", textMuted: "#6B7280",
  border: "#E5E7EB", success: "#059669", successSoft: "#ECFDF5",
  warning: "#B45309", warningSoft: "#FFFBEB", danger: "#DC2626", dangerSoft: "#FEF2F2",
};

// Self-contained layout CSS -- does not depend on Tailwind being configured.
const CSS = `
  * { box-sizing: border-box; }
  button, select, input, textarea { font-family: inherit; font-size: inherit; }
  button { background: none; border: none; cursor: pointer; text-align: center; }
  .flex { display: flex; } .flex-col { flex-direction: column; } .flex-1 { flex: 1 1 0%; }
  .items-center { align-items: center; } .items-start { align-items: flex-start; }
  .justify-center { justify-content: center; } .justify-between { justify-content: space-between; }
  .text-left { text-align: left; } .text-center { text-align: center; } .text-white { color: #fff; }
  .font-medium { font-weight: 500; } .font-semibold { font-weight: 600; }
  .cursor-pointer { cursor: pointer; } .overflow-auto { overflow: auto; } .flex-shrink-0 { flex-shrink: 0; }
  .w-full { width: 100%; } .max-w-sm { max-width: 24rem; } .block { display: block; }
  .gap-1{gap:.25rem}.gap-1\\.5{gap:.375rem}.gap-2{gap:.5rem}.gap-2\\.5{gap:.625rem}.gap-3{gap:.75rem}.gap-4{gap:1rem}
  .grid { display: grid; }
  .grid-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}
  .grid-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}
  .grid-cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}
  .col-span-2{grid-column:span 2 / span 2}
  .space-y-1>*+*{margin-top:.25rem}.space-y-1\\.5>*+*{margin-top:.375rem}
  .space-y-2>*+*{margin-top:.5rem}.space-y-4>*+*{margin-top:1rem}.space-y-5>*+*{margin-top:1.25rem}
  .px-2{padding-left:.5rem;padding-right:.5rem}.px-2\\.5{padding-left:.625rem;padding-right:.625rem}
  .px-3{padding-left:.75rem;padding-right:.75rem}.px-5{padding-left:1.25rem;padding-right:1.25rem}
  .px-6{padding-left:1.5rem;padding-right:1.5rem}
  .py-1{padding-top:.25rem;padding-bottom:.25rem}.py-1\\.5{padding-top:.375rem;padding-bottom:.375rem}
  .py-2{padding-top:.5rem;padding-bottom:.5rem}.py-2\\.5{padding-top:.625rem;padding-bottom:.625rem}
  .py-3\\.5{padding-top:.875rem;padding-bottom:.875rem}.py-5{padding-top:1.25rem;padding-bottom:1.25rem}
  .p-2{padding:.5rem}.p-2\\.5{padding:.625rem}.p-3{padding:.75rem}.p-4{padding:1rem}.p-6{padding:1.5rem}.p-8{padding:2rem}
  .mb-0\\.5{margin-bottom:.125rem}.mb-1{margin-bottom:.25rem}.mb-2{margin-bottom:.5rem}
  .mb-3{margin-bottom:.75rem}.mb-4{margin-bottom:1rem}.mb-6{margin-bottom:1.5rem}.mb-8{margin-bottom:2rem}
  .mt-0\\.5{margin-top:.125rem}.mt-1{margin-top:.25rem}.mt-4{margin-top:1rem}
  .pt-4{padding-top:1rem}.pb-2{padding-bottom:.5rem}
  .text-xs{font-size:.75rem}.text-sm{font-size:.875rem}.text-base{font-size:1rem}.text-xl{font-size:1.25rem}
  .rounded-lg{border-radius:.5rem}.rounded-md{border-radius:.375rem}.rounded-full{border-radius:9999px}
  .max-h-40{max-height:10rem}.max-h-64{max-height:16rem}
  .outline-none{outline:none}
`;
function GlobalStyles() { return <style>{CSS}</style>; }

const MODULES = [
  { key: "dashboard", label: "Dashboard", icon: LayoutGrid, restrictedRoles: ["manager", "supervisor", "admin"] },
  { key: "bar", label: "Bar POS", icon: Wine, gate: "bar" },
  { key: "reception", label: "Reception", icon: DoorOpen, gate: "reception" },
  { key: "housekeeping", label: "Housekeeping", icon: BedDouble, gate: "housekeeping" },
  { key: "laundry", label: "Laundry", icon: Shirt, gate: "laundry" },
  { key: "kitchen", label: "Restaurant & Kitchen", icon: UtensilsCrossed, gate: "kitchen" },
  { key: "power", label: "Power & Generator", icon: Zap, gate: "power" },
  { key: "inventory", label: "Inventory", icon: Package, supervisorOnly: true },
  { key: "staff", label: "Staff", icon: Users, supervisorOnly: true },
  { key: "account", label: "My Account", icon: Settings, alwaysOn: true },
];

function currency(n) { return "\u20a6" + Number(n || 0).toLocaleString(); }

export default function App() {
  const [session, setSession] = useState(null);
  const [activeModule, setActiveModule] = useState("dashboard");
  const [booted, setBooted] = useState(false);
  const [forcePasswordChange, setForcePasswordChange] = useState(false);

  // Managers/supervisors/admins land on the Dashboard; every other role
  // doesn't have Dashboard access at all, so they land directly on their
  // own front instead (their first assigned gate).
  const landingModuleFor = (user) => {
    if (["manager", "supervisor", "admin"].includes(user.role)) return "dashboard";
    return user.effectiveGates?.[0] || "dashboard";
  };

  useEffect(() => {
    const existing = loadSession();
    if (existing) {
      setSession(existing);
      setActiveModule(landingModuleFor(existing.user));
      if (existing.user.mustChangePassword) setForcePasswordChange(true);
    }
    setBooted(true);
  }, []);

  const handleLogin = async (username, password) => {
    const { token, user, effectiveGates, mustChangePassword } = await api.login(username, password);
    const fullUser = { ...user, effectiveGates, mustChangePassword };
    saveSession(token, fullUser);
    setSession({ token, user: fullUser });
    setActiveModule(landingModuleFor(fullUser));
    if (mustChangePassword) setForcePasswordChange(true);
  };

  const handleLogout = () => {
    clearSession();
    setSession(null);
    setForcePasswordChange(false);
  };

  const handlePasswordChanged = () => {
    const updatedUser = { ...session.user, mustChangePassword: false };
    saveSession(session.token, updatedUser);
    setSession({ ...session, user: updatedUser });
    setForcePasswordChange(false);
  };

  const handleAccountUpdated = (updatedFields) => {
    const updatedUser = { ...session.user, ...updatedFields };
    saveSession(session.token, updatedUser);
    setSession({ ...session, user: updatedUser });
  };

  if (!booted) return null;

  if (!session) {
    return (
      <div style={{ background: C.bg, minHeight: 600 }} className="w-full flex items-center justify-center p-8">
        <GlobalStyles />
        <Login onLogin={handleLogin} />
      </div>
    );
  }

  const user = session.user;

  if (forcePasswordChange) {
    return (
      <div style={{ background: C.bg, minHeight: 600 }} className="w-full flex items-center justify-center p-8">
        <GlobalStyles />
        <ForceChangePassword onDone={handlePasswordChanged} onLogout={handleLogout} />
      </div>
    );
  }

  const isSupervisor = ["supervisor", "admin"].includes(user.role);
  const canSeeDashboard = ["manager", "supervisor", "admin"].includes(user.role);
  const unlocked = (m) => {
    if (m.alwaysOn) return true;
    if (m.restrictedRoles) return m.restrictedRoles.includes(user.role);
    if (m.supervisorOnly) return isSupervisor;
    return user.effectiveGates?.includes(m.gate);
  };

  return (
    <div style={{ background: C.bg, minHeight: 600, fontFamily: "Inter, sans-serif" }} className="w-full flex">
      <GlobalStyles />
      <Sidebar user={user} active={activeModule} onSelect={setActiveModule} unlocked={unlocked} />
      <div className="flex-1 flex flex-col">
        <TopBar user={user} onLogout={handleLogout} moduleLabel={MODULES.find((m) => m.key === activeModule)?.label} />
        <div className="p-6 flex-1">
          {activeModule === "dashboard" && canSeeDashboard && <Dashboard user={user} />}
          {activeModule === "bar" && unlocked(MODULES[1]) && <PosGate gate="bar" label="Bar" user={user} />}
          {activeModule === "kitchen" && unlocked(MODULES[5]) && <PosGate gate="kitchen" label="Kitchen" user={user} />}
          {activeModule === "reception" && unlocked(MODULES[2]) && <ReceptionGate user={user} />}
          {activeModule === "housekeeping" && unlocked(MODULES[3]) && <HousekeepingGate />}
          {activeModule === "laundry" && unlocked(MODULES[4]) && <LaundryGate user={user} />}
          {activeModule === "power" && unlocked(MODULES[6]) && <PowerGate />}
          {activeModule === "inventory" && isSupervisor && <InventoryGate />}
          {activeModule === "staff" && isSupervisor && <StaffGate />}
          {activeModule === "account" && <MyAccountGate user={user} onUpdated={handleAccountUpdated} />}
          {(activeModule === "dashboard" && !canSeeDashboard) && (
            <p style={{ color: C.textMuted }} className="text-sm">
              You don't have any gates assigned yet. Ask a supervisor to assign you to a front.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Shell ---------- */
function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      await onLogin(username.trim(), password);
    } catch (err) {
      setError(err.message || "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full max-w-sm">
      <div className="flex justify-center mb-6">
        <div style={{ width: 40, height: 40, background: C.accent, borderRadius: 10 }} className="flex items-center justify-center">
          <DoorOpen size={20} color="white" />
        </div>
      </div>
      <h1 style={{ color: C.text }} className="text-xl font-semibold text-center mb-1">Clear Gates Hotel</h1>
      <p style={{ color: C.textMuted }} className="text-sm text-center mb-6">Sign in to the staff console</p>
      <form onSubmit={submit} className="space-y-4" style={{ background: "white", padding: 24, borderRadius: 12, border: `1px solid ${C.border}` }}>
        <div>
          <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Username</label>
          <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="j.okafor" className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={{ border: `1px solid ${C.border}` }} />
        </div>
        <div>
          <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Password</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={{ border: `1px solid ${C.border}` }} />
        </div>
        {error && <p style={{ color: C.danger }} className="text-xs">{error}</p>}
        <button type="submit" disabled={busy} className="w-full py-2.5 rounded-lg text-sm font-medium text-white" style={{ background: C.accent, opacity: busy ? 0.7 : 1 }}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <div style={{ color: C.textMuted }} className="text-xs text-center mt-4 space-y-1">
        <p>Seeded demo logins (password: <code>password123</code>):</p>
        <p><code>j.okafor</code> · <code>f.desk</code> · <code>h.keep</code> · <code>l.aundry</code> · <code>k.chen</code> · <code>e.eng</code> · <code>manager</code> · <code>supervisor</code></p>
      </div>
    </div>
  );
}

function ForceChangePassword({ onDone, onLogout }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) { setError("New password must be at least 6 characters."); return; }
    if (newPassword !== confirmPassword) { setError("New password and confirmation don't match."); return; }
    setError(""); setBusy(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      onDone();
    } catch (err) {
      setError(err.message || "Could not change password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full max-w-sm">
      <div className="flex justify-center mb-6">
        <div style={{ width: 40, height: 40, background: C.warning, borderRadius: 10 }} className="flex items-center justify-center">
          <KeyRound size={20} color="white" />
        </div>
      </div>
      <h1 style={{ color: C.text }} className="text-xl font-semibold text-center mb-1">Set a new password</h1>
      <p style={{ color: C.textMuted }} className="text-sm text-center mb-6">Your account was issued a temporary password. Set your own before continuing.</p>
      <form onSubmit={submit} className="space-y-4" style={{ background: "white", padding: 24, borderRadius: 12, border: `1px solid ${C.border}` }}>
        <div>
          <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Temporary password</label>
          <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={{ border: `1px solid ${C.border}` }} />
        </div>
        <div>
          <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">New password</label>
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={{ border: `1px solid ${C.border}` }} />
        </div>
        <div>
          <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Confirm new password</label>
          <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={{ border: `1px solid ${C.border}` }} />
        </div>
        {error && <p style={{ color: C.danger }} className="text-xs">{error}</p>}
        <button type="submit" disabled={busy} className="w-full py-2.5 rounded-lg text-sm font-medium text-white" style={{ background: C.accent, opacity: busy ? 0.7 : 1 }}>
          {busy ? "Saving…" : "Set password and continue"}
        </button>
      </form>
      <button onClick={onLogout} className="w-full text-center mt-4 text-xs" style={{ color: C.textMuted }}>Sign out instead</button>
    </div>
  );
}

function Sidebar({ user, active, onSelect, unlocked }) {
  return (
    <div style={{ width: 236, background: C.sidebar, flexShrink: 0 }} className="flex flex-col py-5">
      <div className="flex items-center gap-2.5 px-5 mb-8">
        <div style={{ width: 30, height: 30, background: C.accent, borderRadius: 8 }} className="flex items-center justify-center">
          <DoorOpen size={16} color="white" />
        </div>
        <span style={{ color: "white" }} className="text-sm font-semibold">Clear Gates</span>
      </div>
      <div className="flex-1 px-3 space-y-1">
        {MODULES.filter((m) => !((m.supervisorOnly || m.restrictedRoles) && !unlocked(m))).map((m) => {
          const ok = unlocked(m);
          const Icon = m.icon;
          const isActive = active === m.key;
          return (
            <button key={m.key} disabled={!ok} onClick={() => ok && onSelect(m.key)}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-left"
              style={{ background: isActive ? C.accent : "transparent", color: ok ? (isActive ? "white" : "#D1D5DB") : C.sidebarMuted, cursor: ok ? "pointer" : "not-allowed" }}>
              {ok ? <Icon size={16} /> : <Lock size={14} />}
              <span className="flex-1">{m.label}</span>
            </button>
          );
        })}
      </div>
      <div className="px-5 pt-4" style={{ borderTop: `1px solid #1F2937` }}>
        <p style={{ color: C.sidebarMuted }} className="text-xs">{user.role.replace("_", " ")}</p>
      </div>
    </div>
  );
}

function TopBar({ user, onLogout, moduleLabel }) {
  return (
    <div className="flex items-center justify-between px-6 py-3.5" style={{ background: "white", borderBottom: `1px solid ${C.border}` }}>
      <h2 style={{ color: C.text }} className="text-base font-semibold">{moduleLabel}</h2>
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg" style={{ background: C.bg }}>
          <Search size={14} color={C.textMuted} /><span style={{ color: C.textMuted }} className="text-xs">Search…</span>
        </div>
        <div className="flex items-center gap-2">
          <div style={{ width: 28, height: 28, background: C.accentSoft, color: C.accent }} className="rounded-full flex items-center justify-center text-xs font-medium">
            {user.name.split(" ").map((n) => n[0]).join("")}
          </div>
          <span style={{ color: C.text }} className="text-sm">{user.name}</span>
          <ChevronDown size={14} color={C.textMuted} />
        </div>
        <button onClick={onLogout} className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg" style={{ color: C.textMuted, border: `1px solid ${C.border}` }}>
          <LogOut size={13} /> Sign out
        </button>
      </div>
    </div>
  );
}

/* ---------- Shared bits ---------- */
function StatCard({ label, value, sub, tone }) {
  const toneColor = tone === "danger" ? C.danger : tone === "warning" ? C.warning : tone === "success" ? C.success : tone === "accent" ? C.accent : C.text;
  return (
    <div style={{ background: "white", border: `1px solid ${C.border}`, borderRadius: 12, padding: 16 }}>
      <p style={{ color: C.textMuted }} className="text-xs mb-1">{label}</p>
      <p style={{ color: toneColor }} className="text-xl font-semibold">{value}</p>
      {sub && <p style={{ color: C.textMuted }} className="text-xs mt-1">{sub}</p>}
    </div>
  );
}
function Badge({ children, tone = "default" }) {
  const map = { default: { bg: C.bg, color: C.textMuted }, success: { bg: C.successSoft, color: C.success }, warning: { bg: C.warningSoft, color: C.warning }, danger: { bg: C.dangerSoft, color: C.danger }, accent: { bg: C.accentSoft, color: C.accent } };
  const s = map[tone];
  return <span style={{ background: s.bg, color: s.color }} className="text-xs font-medium px-2 py-1 rounded-md">{children}</span>;
}
function Panel({ title, children }) {
  return (
    <div style={{ background: "white", border: `1px solid ${C.border}`, borderRadius: 12 }} className="p-4">
      {title && <h3 style={{ color: C.text }} className="text-sm font-semibold mb-3">{title}</h3>}
      {children}
    </div>
  );
}
function ErrorBanner({ error }) {
  if (!error) return null;
  return (
    <div className="flex items-center gap-2 p-3 rounded-lg text-sm mb-4" style={{ background: C.dangerSoft, color: C.danger }}>
      <AlertTriangle size={15} /> {error}
    </div>
  );
}
function Loading() {
  return <p style={{ color: C.textMuted }} className="text-sm">Loading…</p>;
}

/* ---------- Dashboard ---------- */
function Dashboard({ user }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getAnalyticsSummary().then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorBanner error={error} />;
  if (!data) return <Loading />;

  const { occupancy, revenueByGate, revenueToday, openBalances, fuelSpend, trend, topItems } = data;
  const gateRevenueRows = [
    { label: "Bar", value: revenueByGate.bar, color: C.accent },
    { label: "Kitchen", value: revenueByGate.kitchen, color: C.success },
    { label: "Laundry", value: revenueByGate.laundry, color: C.warning },
  ];
  const maxGateRevenue = Math.max(1, ...gateRevenueRows.map((r) => r.value));
  const maxTrendRevenue = Math.max(1, ...trend.map((d) => d.bar + d.kitchen + d.laundry));
  const canSeeAudit = ["manager", "supervisor", "admin"].includes(user?.role);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-4 gap-4">
        <StatCard label="Occupied rooms" value={`${occupancy.occupied}/${occupancy.total}`} sub="Live" />
        <StatCard label="Revenue today" value={currency(revenueToday)} tone="success" />
        <StatCard label="Open guest balances" value={currency(openBalances)} tone={openBalances > 0 ? "accent" : "success"} />
        <StatCard label="Diesel spend (logged)" value={currency(fuelSpend)} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Panel title="Revenue by sales point">
          <div className="space-y-3">
            {gateRevenueRows.map((r) => (
              <div key={r.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span style={{ color: C.text }} className="font-medium">{r.label}</span>
                  <span style={{ color: C.textMuted }}>{currency(r.value)}</span>
                </div>
                <div style={{ background: C.bg, borderRadius: 6, height: 8, overflow: "hidden" }}>
                  <div style={{ width: `${(r.value / maxGateRevenue) * 100}%`, background: r.color, height: "100%", borderRadius: 6 }} />
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="7-day revenue trend">
          <div className="flex items-end gap-2" style={{ height: 110 }}>
            {trend.map((d) => {
              const dayTotal = d.bar + d.kitchen + d.laundry;
              const h = Math.max(2, (dayTotal / maxTrendRevenue) * 100);
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center justify-end" style={{ height: "100%" }}>
                  <div title={`${d.date}: ${currency(dayTotal)}`} style={{ width: "100%", height: `${h}%`, background: C.accent, borderRadius: "4px 4px 0 0" }} />
                  <span style={{ color: C.textMuted }} className="text-xs mt-1">{d.date.slice(5)}</span>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      <Panel title="Top selling items (bar + kitchen)">
        {topItems.length === 0 ? (
          <p style={{ color: C.textMuted }} className="text-xs">No orders recorded yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead><tr style={{ color: C.textMuted }} className="text-left text-xs"><th className="font-medium pb-2">Item</th><th className="font-medium pb-2">Qty sold</th><th className="font-medium pb-2">Revenue</th></tr></thead>
            <tbody>
              {topItems.map((i) => (
                <tr key={i.name}>
                  <td className="py-1.5" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{i.name}</td>
                  <td className="py-1.5" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{i.qty}</td>
                  <td className="py-1.5" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{currency(i.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {canSeeAudit && <RevenueSummaryPanel />}
      {canSeeAudit && <DailyRevenuePanel />}
      {canSeeAudit && <SalesRangePanel />}
    </div>
  );
}

/* ---------- Revenue summary: Day / Week / Month / YTD across all fronts ---------- */
function RevenueSummaryPanel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getSalesSummary().then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <ErrorBanner error={error} />;
  if (!data) return <Loading />;

  const periods = [
    { key: "today", label: "Today" },
    { key: "week", label: "This week" },
    { key: "month", label: "This month" },
    { key: "ytd", label: "Year to date" },
  ];

  return (
    <Panel title="Revenue — all fronts combined">
      <div className="grid grid-cols-4 gap-4">
        {periods.map((p) => {
          const w = data[p.key];
          return (
            <div key={p.key} className="p-3 rounded-lg" style={{ background: C.bg }}>
              <p style={{ color: C.textMuted }} className="text-xs mb-1">{p.label}</p>
              <p style={{ color: C.text }} className="text-lg font-semibold mb-2">{currency(w.salesBySource.total)}</p>
              <div className="flex justify-between text-xs">
                <span style={{ color: C.success }}>Collected {currency(w.collectedByMethod.total)}</span>
                <span style={{ color: C.warning }}>Owed {currency(w.outstanding)}</span>
              </div>
            </div>
          );
        })}
      </div>
      <p style={{ color: C.textMuted }} className="text-xs mt-3">
        Sales = charges posted (bar, kitchen, laundry, room charges) regardless of payment status. Collected = actual cash/card/transfer received in that window, from any charge regardless of when it was posted.
      </p>
    </Panel>
  );
}


function DailyRevenuePanel() {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(todayStr);
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(() => {
    api.getDailyRevenue(date).then(setReport).catch((e) => setError(e.message));
  }, [date]);
  useEffect(load, [load]);

  const download = async () => {
    setDownloading(true); setError("");
    try {
      const { blob, filename } = await api.downloadDailyRevenueCsv(date);
      downloadBlob(blob, filename);
    } catch (e) { setError(e.message); } finally { setDownloading(false); }
  };

  return (
    <Panel>
      <div className="flex items-center justify-between mb-4">
        <h3 style={{ color: C.text }} className="text-sm font-semibold">Daily revenue (audit)</h3>
        <div className="flex items-center gap-2">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-2 py-1.5 rounded-lg text-xs" style={{ border: `1px solid ${C.border}` }} />
          <button onClick={download} disabled={downloading} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white" style={{ background: C.accent, opacity: downloading ? 0.7 : 1 }}>
            <Download size={13} /> {downloading ? "Preparing…" : "Download CSV"}
          </button>
        </div>
      </div>

      <ErrorBanner error={error} />
      {!report ? <Loading /> : (
        <>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <p style={{ color: C.textMuted }} className="text-xs font-medium mb-2">Sales by source (accrual — posted regardless of payment status)</p>
              <div className="space-y-1">
                {Object.entries(report.salesBySource).filter(([k]) => k !== "total").map(([k, v]) => (
                  <div key={k} className="flex justify-between text-xs"><span style={{ color: C.text, textTransform: "capitalize" }}>{k}</span><span style={{ color: C.textMuted }}>{currency(v)}</span></div>
                ))}
                <div className="flex justify-between text-sm font-medium" style={{ borderTop: `1px solid ${C.border}`, paddingTop: 6, marginTop: 4 }}>
                  <span>Total sales</span><span>{currency(report.salesBySource.total)}</span>
                </div>
              </div>
            </div>
            <div>
              <p style={{ color: C.textMuted }} className="text-xs font-medium mb-2">Collected by payment method (cash basis — actually received today)</p>
              <div className="space-y-1">
                {Object.entries(report.collectedByMethod).filter(([k]) => k !== "total").map(([k, v]) => (
                  <div key={k} className="flex justify-between text-xs"><span style={{ color: C.text, textTransform: "capitalize" }}>{k}</span><span style={{ color: C.success }}>{currency(v)}</span></div>
                ))}
                <div className="flex justify-between text-sm font-medium" style={{ borderTop: `1px solid ${C.border}`, paddingTop: 6, marginTop: 4 }}>
                  <span>Total collected</span><span>{currency(report.collectedByMethod.total)}</span>
                </div>
              </div>
              <div className="flex justify-between text-xs mt-2" style={{ color: C.warning }}>
                <span>Charged to room, not yet collected</span><span>{currency(report.outstanding)}</span>
              </div>
            </div>
          </div>

          <p style={{ color: C.textMuted }} className="text-xs font-medium mb-2">Transaction detail</p>
          <div className="max-h-64 overflow-auto">
            <table className="w-full text-xs">
              <thead><tr style={{ color: C.textMuted }} className="text-left"><th className="font-medium pb-2">Time</th><th className="font-medium pb-2">Type</th><th className="font-medium pb-2">Source</th><th className="font-medium pb-2">Description</th><th className="font-medium pb-2">Method</th><th className="font-medium pb-2">Amount</th><th className="font-medium pb-2">Staff</th></tr></thead>
              <tbody>
                {report.transactions.length === 0 && <tr><td colSpan={7} className="py-2" style={{ color: C.textMuted }}>No transactions this day.</td></tr>}
                {report.transactions.map((t, i) => (
                  <tr key={i}>
                    <td className="py-1.5" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{new Date(t.time).toLocaleTimeString()}</td>
                    <td className="py-1.5" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{t.type}</td>
                    <td className="py-1.5" style={{ color: C.text, borderTop: `1px solid ${C.border}`, textTransform: "capitalize" }}>{t.source}</td>
                    <td className="py-1.5" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{t.description}</td>
                    <td className="py-1.5" style={{ borderTop: `1px solid ${C.border}` }}><Badge tone={t.method === "room charge" ? "warning" : "success"}>{t.method}</Badge></td>
                    <td className="py-1.5" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{currency(t.amount)}</td>
                    <td className="py-1.5" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{t.staff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}

/* ---------- Sales record export for a range of days/weeks/months ---------- */
function SalesRangePanel() {
  const todayStr = new Date().toISOString().slice(0, 10);
  const weekAgoStr = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [start, setStart] = useState(weekAgoStr);
  const [end, setEnd] = useState(todayStr);
  const [groupBy, setGroupBy] = useState("day");
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(() => {
    setLoading(true); setError("");
    api.getSalesRange(start, end, groupBy).then(setReport).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [start, end, groupBy]);
  useEffect(load, [load]);

  const download = async () => {
    setDownloading(true); setError("");
    try {
      const { blob, filename } = await api.downloadSalesRangeCsv(start, end, groupBy);
      downloadBlob(blob, filename);
    } catch (e) { setError(e.message); } finally { setDownloading(false); }
  };

  return (
    <Panel>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h3 style={{ color: C.text }} className="text-sm font-semibold">Sales record (range export)</h3>
        <div className="flex items-center gap-2">
          <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="px-2 py-1.5 rounded-lg text-xs" style={{ border: `1px solid ${C.border}` }} />
          <span style={{ color: C.textMuted }} className="text-xs">to</span>
          <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="px-2 py-1.5 rounded-lg text-xs" style={{ border: `1px solid ${C.border}` }} />
          <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)} className="px-2 py-1.5 rounded-lg text-xs" style={{ border: `1px solid ${C.border}` }}>
            <option value="day">By day</option>
            <option value="week">By week</option>
            <option value="month">By month</option>
          </select>
          <button onClick={download} disabled={downloading} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white" style={{ background: C.accent, opacity: downloading ? 0.7 : 1 }}>
            <Download size={13} /> {downloading ? "Preparing…" : "Download CSV"}
          </button>
        </div>
      </div>

      <ErrorBanner error={error} />
      {loading || !report ? <Loading /> : (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ color: C.textMuted }} className="text-left">
                <th className="font-medium pb-2">Period</th>
                <th className="font-medium pb-2">Bar</th>
                <th className="font-medium pb-2">Kitchen</th>
                <th className="font-medium pb-2">Laundry</th>
                <th className="font-medium pb-2">Room</th>
                <th className="font-medium pb-2">Total sales</th>
                <th className="font-medium pb-2">Collected</th>
                <th className="font-medium pb-2">Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.period}>
                  <td className="py-1.5" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{r.period}</td>
                  <td className="py-1.5" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{currency(r.salesBySource.bar)}</td>
                  <td className="py-1.5" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{currency(r.salesBySource.kitchen)}</td>
                  <td className="py-1.5" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{currency(r.salesBySource.laundry)}</td>
                  <td className="py-1.5" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{currency(r.salesBySource.roomcharge)}</td>
                  <td className="py-1.5" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{currency(r.salesBySource.total)}</td>
                  <td className="py-1.5" style={{ color: C.success, borderTop: `1px solid ${C.border}` }}>{currency(r.collectedByMethod.total)}</td>
                  <td className="py-1.5" style={{ color: C.warning, borderTop: `1px solid ${C.border}` }}>{currency(r.outstanding)}</td>
                </tr>
              ))}
              {report.rows.length > 0 && (
                <tr>
                  <td className="py-1.5 font-medium" style={{ color: C.text, borderTop: `2px solid ${C.border}` }}>Grand total</td>
                  <td className="py-1.5" style={{ color: C.text, borderTop: `2px solid ${C.border}` }}>{currency(report.grandTotal.salesBySource.bar)}</td>
                  <td className="py-1.5" style={{ color: C.text, borderTop: `2px solid ${C.border}` }}>{currency(report.grandTotal.salesBySource.kitchen)}</td>
                  <td className="py-1.5" style={{ color: C.text, borderTop: `2px solid ${C.border}` }}>{currency(report.grandTotal.salesBySource.laundry)}</td>
                  <td className="py-1.5" style={{ color: C.text, borderTop: `2px solid ${C.border}` }}>{currency(report.grandTotal.salesBySource.roomcharge)}</td>
                  <td className="py-1.5 font-medium" style={{ color: C.text, borderTop: `2px solid ${C.border}` }}>{currency(report.grandTotal.salesBySource.total)}</td>
                  <td className="py-1.5 font-medium" style={{ color: C.success, borderTop: `2px solid ${C.border}` }}>{currency(report.grandTotal.collectedByMethod.total)}</td>
                  <td className="py-1.5 font-medium" style={{ color: C.warning, borderTop: `2px solid ${C.border}` }}>{currency(report.grandTotal.outstanding)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/* ---------- Bar / Kitchen POS ---------- */
function PosGate({ gate, label, user }) {
  const [rooms, setRooms] = useState([]);
  const [orders, setOrders] = useState([]);
  const [menu, setMenu] = useState([]);
  const [cart, setCart] = useState([]);
  const [roomId, setRoomId] = useState("");
  const [payment, setPayment] = useState("room_charge");
  const [roomService, setRoomService] = useState(false);
  const [printOnComplete, setPrintOnComplete] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    Promise.all([api.getRooms(), api.getOrders(gate), api.getGateMenu(gate)])
      .then(([r, o, m]) => { setRooms(r); setOrders(o); setMenu(m); })
      .catch((e) => setError(e.message));
  }, [gate]);
  useEffect(load, [load]);

  const addItem = (item) => setCart((prev) => {
    const found = prev.find((c) => c.itemId === item._id);
    if (found) return prev.map((c) => (c.itemId === item._id ? { ...c, qty: c.qty + 1 } : c));
    return [...prev, { itemId: item._id, name: item.itemName, price: item.sellPrice, qty: 1 }];
  });
  const removeItem = (itemId) => setCart((prev) => prev.filter((c) => c.itemId !== itemId));
  const total = cart.reduce((s, c) => s + c.price * c.qty, 0);

  const roomLabel = (id) => rooms.find((r) => r._id === id)?.roomNumber;

  const printOrderReceipt = (order) => {
    printReceipt({
      title: `${label} receipt`,
      meta: [
        { label: "Date", value: new Date(order.createdAt || Date.now()).toLocaleString() },
        { label: "Served by", value: user?.name || "—" },
        { label: "Payment", value: order.paymentMethod.replace("_", " ") },
        ...(order.room || roomId ? [{ label: "Room", value: `${roomLabel(order.room?._id || order.room || roomId) || ""}` }] : []),
      ],
      lines: order.items.map((i) => ({ label: `${i.qty}x ${i.name}`, value: currency(i.qty * i.price) })),
      total: currency(order.total),
      footer: order.roomService ? "Room service delivery charge applied to folio" : "Thank you for staying with us",
    });
  };

  const checkout = async () => {
    if (cart.length === 0) return;
    setError(""); setBusy(true);
    try {
      const order = await api.createOrder(gate, {
        items: cart.map(({ itemId, name, qty, price }) => ({ itemId, name, qty, price })),
        total, paymentMethod: payment, roomId: payment === "room_charge" ? roomId : undefined,
        roomService: payment === "room_charge" ? roomService : undefined,
      });
      if (printOnComplete) printOrderReceipt(order);
      setCart([]); setRoomId(""); setRoomService(false);
      load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <ErrorBanner error={error} />
      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Orders today" value={orders.length} />
        <StatCard label="Revenue" value={currency(orders.reduce((s, o) => s + o.total, 0))} tone="success" />
        <StatCard label="Cart total" value={currency(total)} tone="accent" />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Panel title="Menu">
          {menu.length === 0 && <p style={{ color: C.textMuted }} className="text-xs">No items yet — ask a supervisor to add inventory for this front.</p>}
          <div className="grid grid-cols-2 gap-2">
            {menu.map((item) => (
              <button key={item._id} onClick={() => addItem(item)} className="flex items-center justify-between px-3 py-2.5 rounded-lg text-left text-sm" style={{ border: `1px solid ${C.border}` }}>
                <span style={{ color: C.text }}>{item.itemName}</span><span style={{ color: C.textMuted }} className="text-xs">{currency(item.sellPrice)}</span>
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="Order">
          {cart.length === 0 && <p style={{ color: C.textMuted }} className="text-xs mb-4">Tap menu items to add.</p>}
          <div className="space-y-2 mb-4">
            {cart.map((c) => (
              <div key={c.itemId} className="flex items-center justify-between text-sm">
                <span style={{ color: C.text }}>{c.qty}x {c.name}</span>
                <div className="flex items-center gap-2">
                  <span style={{ color: C.textMuted }} className="text-xs">{currency(c.price * c.qty)}</span>
                  <button onClick={() => removeItem(c.itemId)}><Trash2 size={13} color={C.danger} /></button>
                </div>
              </div>
            ))}
          </div>
          <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Payment</label>
          <select value={payment} onChange={(e) => setPayment(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }}>
            <option value="room_charge">Charge to room</option><option value="cash">Cash</option><option value="card">Card</option>
          </select>
          {payment === "room_charge" && (
            <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }}>
              <option value="">Select room</option>
              {rooms.filter((r) => r.status === "occupied").map((r) => <option key={r._id} value={r._id}>Room {r.roomNumber}</option>)}
            </select>
          )}
          {payment === "room_charge" && (
            <label className="flex items-center gap-2 mb-3 text-xs" style={{ color: C.textMuted }}>
              <input type="checkbox" checked={roomService} onChange={(e) => setRoomService(e.target.checked)} />
              Deliver to room (adds room service charge)
            </label>
          )}
          <label className="flex items-center gap-2 mb-3 text-xs" style={{ color: C.textMuted }}>
            <input type="checkbox" checked={printOnComplete} onChange={(e) => setPrintOnComplete(e.target.checked)} />
            Print receipt on completion
          </label>
          <button onClick={checkout} disabled={busy} className="w-full py-2.5 rounded-lg text-sm font-medium text-white" style={{ background: C.accent, opacity: busy ? 0.7 : 1 }}>
            {busy ? "Placing…" : "Complete order"}
          </button>
        </Panel>
        <Panel title="Transactions">
          <div className="space-y-2 max-h-64 overflow-auto">
            {orders.length === 0 && <p style={{ color: C.textMuted }} className="text-xs">No orders yet.</p>}
            {orders.map((o) => (
              <div key={o._id} className="text-xs py-1.5" style={{ borderBottom: `1px solid ${C.border}` }}>
                <div className="flex items-center justify-between">
                  <span style={{ color: C.text }}>{o.items.map((i) => `${i.qty}x ${i.name}`).join(", ")}</span>
                  <button onClick={() => printOrderReceipt(o)} title="Reprint receipt"><Printer size={13} color={C.textMuted} /></button>
                </div>
                <div className="flex justify-between mt-0.5" style={{ color: C.textMuted }}>
                  <span>{o.paymentMethod}{o.room?.roomNumber ? ` · Room ${o.room.roomNumber}` : ""} · {o.servedBy?.name || "—"}</span><span>{currency(o.total)}</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

/* ---------- Reception ---------- */
function ReceptionGate({ user }) {
  const [rooms, setRooms] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState(null);
  const [folio, setFolio] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [printOnCheckout, setPrintOnCheckout] = useState(true);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [printOnPayment, setPrintOnPayment] = useState(true);

  const load = useCallback(() => {
    Promise.all([api.getRooms(), api.getReservations("checked_in"), api.getReservations("checked_out")])
      .then(([r, res, hist]) => { setRooms(r); setReservations(res); setHistory(hist); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const reservationForRoom = (roomId) => reservations.find((r) => (r.room?._id || r.room) === roomId);

  const reprintPastBill = async (reservation) => {
    setError("");
    try {
      const folio = await api.getFolioByReservation(reservation._id);
      printReceipt({
        title: "Final bill (reprint)",
        meta: [
          { label: "Guest", value: reservation.guestName },
          { label: "Room", value: reservation.room?.roomNumber ?? "" },
          { label: "Checked in", value: `${new Date(reservation.checkIn).toLocaleDateString()} by ${reservation.checkedInBy?.name || "—"}` },
          { label: "Checked out", value: `${reservation.actualCheckOut ? new Date(reservation.actualCheckOut).toLocaleDateString() : "—"} by ${reservation.checkedOutBy?.name || "—"}` },
        ],
        lines: folio.charges.map((c) => ({ label: `${c.source} — ${c.description}`, value: currency(c.amount) })),
        total: currency(folio.charges.reduce((s, c) => s + c.amount, 0) - folio.payments.reduce((s, p) => s + p.amount, 0)),
        footer: "Reprinted copy",
      });
    } catch (e) { setError(e.message); }
  };

  const openFolio = async (room) => {
    setSelected(room); setFolio(null); setError("");
    if (room.status === "occupied") {
      try { setFolio(await api.getFolio(room._id)); } catch (e) { setError(e.message); }
    }
  };

  const refreshFolio = async (room) => {
    try { setFolio(await api.getFolio(room._id)); } catch (e) { setError(e.message); }
  };

  const checkIn = async (room) => {
    const guestName = prompt("Guest name for check-in?");
    if (!guestName) return;
    const nightsInput = prompt("Number of nights?", "1");
    const nights = Number(nightsInput);
    if (!nights || nights < 1) { setError("Enter a valid number of nights."); return; }

    setBusy(true); setError("");
    try {
      const checkInDate = new Date();
      const reservation = await api.createReservation({ guestName, roomId: room._id, checkIn: checkInDate, nights, rateAgreed: room.rate });
      await api.checkIn(reservation._id);
      load();
      await openFolio({ ...room, status: "occupied" });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const extendStay = async (room) => {
    const reservation = reservationForRoom(room._id);
    if (!reservation) { setError("No active reservation found for this room."); return; }
    const nightsInput = prompt("Extend by how many nights?", "1");
    const nights = Number(nightsInput);
    if (!nights || nights < 1) return;

    setBusy(true); setError("");
    try {
      await api.extendStay(reservation._id, nights);
      load();
      await refreshFolio(room);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const recordPayment = async (room) => {
    const amount = Number(paymentAmount);
    if (!amount || amount <= 0) { setError("Enter a valid payment amount."); return; }
    setBusy(true); setError("");
    try {
      const updated = await api.addPayment(room._id, { amount, method: paymentMethod });
      if (printOnPayment) {
        printReceipt({
          title: "Payment receipt",
          meta: [
            { label: "Room", value: room.roomNumber },
            { label: "Received by", value: user?.name || "—" },
            { label: "Method", value: paymentMethod },
            { label: "Date", value: new Date().toLocaleString() },
          ],
          lines: [{ label: "Payment received", value: currency(amount) }],
          total: `${currency(amount)}  (balance now ${currency(updated.balance)})`,
          footer: "Thank you",
        });
      }
      setPaymentAmount("");
      setFolio(updated);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const checkOut = async (room) => {
    const reservation = reservationForRoom(room._id);
    if (!reservation) { setError("No active reservation found for this room."); return; }
    setBusy(true); setError("");
    try {
      const result = await api.checkOut(reservation._id);
      if (printOnCheckout) {
        printReceipt({
          title: "Final bill",
          meta: [
            { label: "Guest", value: reservation.guestName },
            { label: "Room", value: room.roomNumber },
            { label: "Checked out", value: new Date().toLocaleString() },
            { label: "Closed by", value: user?.name || "—" },
          ],
          lines: result.folio.charges.map((c) => ({ label: `${c.source} — ${c.description}`, value: currency(c.amount) })),
          total: currency(result.folio.charges.reduce((s, c) => s + c.amount, 0) - result.folio.payments.reduce((s, p) => s + p.amount, 0)),
          footer: "Safe travels — we hope to see you again",
        });
      }
      setSelected(null); setFolio(null);
      load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  // Merge charges + payments into one chronological timeline for display.
  const timeline = folio
    ? [
        ...folio.charges.map((c) => ({ kind: "charge", at: c.postedAt, label: `${c.source} — ${c.description}`, amount: c.amount })),
        ...folio.payments.map((p) => ({ kind: "payment", at: p.receivedAt, label: `Payment (${p.method})`, amount: -p.amount })),
      ].sort((a, b) => new Date(a.at) - new Date(b.at))
    : [];

  const activeReservation = selected ? reservationForRoom(selected._id) : null;
  const nights = activeReservation ? Math.max(1, Math.ceil((new Date(activeReservation.checkOut) - new Date(activeReservation.checkIn)) / (24 * 60 * 60 * 1000))) : null;

  return (
    <div className="space-y-5">
      <ErrorBanner error={error} />
      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Occupied" value={`${rooms.filter((r) => r.status === "occupied").length}/${rooms.length}`} />
        <StatCard label="Vacant clean" value={rooms.filter((r) => r.status === "vacant_clean").length} tone="success" />
        <StatCard label="Awaiting cleaning" value={rooms.filter((r) => r.status === "vacant_dirty").length} tone="warning" />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <div className="col-span-2">
          <Panel title="Rooms">
            <table className="w-full text-sm">
              <thead><tr style={{ color: C.textMuted }} className="text-left text-xs"><th className="font-medium pb-2">Room</th><th className="font-medium pb-2">Type</th><th className="font-medium pb-2">Guest</th><th className="font-medium pb-2">Check-out</th><th className="font-medium pb-2">Status</th></tr></thead>
              <tbody>
                {rooms.map((r) => {
                  const res = reservationForRoom(r._id);
                  return (
                    <tr key={r._id} onClick={() => openFolio(r)} className="cursor-pointer" style={{ background: selected?._id === r._id ? C.accentSoft : "transparent" }}>
                      <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{r.roomNumber}</td>
                      <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{r.type}</td>
                      <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{res?.guestName || "—"}</td>
                      <td className="py-2" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{res ? new Date(res.checkOut).toLocaleDateString() : "—"}</td>
                      <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}><Badge tone={r.status === "occupied" ? "accent" : r.status === "vacant_dirty" ? "warning" : "success"}>{r.status.replace("_", " ")}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        </div>
        <Panel title="Folio">
          {!selected ? <p style={{ color: C.textMuted }} className="text-xs">Select a room to view its folio.</p> : (
            <>
              <p style={{ color: C.text }} className="text-sm font-medium mb-0.5">Room {selected.roomNumber}</p>
              <p style={{ color: C.textMuted }} className="text-xs mb-3">
                {selected.type} · {currency(selected.rate)}/night{nights ? ` · ${nights} night(s)` : ""}
                {activeReservation ? ` · out ${new Date(activeReservation.checkOut).toLocaleDateString()}` : ""}
              </p>

              {selected.status === "occupied" && folio && (
                <>
                  <p style={{ color: C.textMuted }} className="text-xs font-medium mb-1.5">Timeline</p>
                  <div className="space-y-1.5 mb-3 max-h-40 overflow-auto">
                    {timeline.length === 0 && <p style={{ color: C.textMuted }} className="text-xs">No activity yet.</p>}
                    {timeline.map((t, i) => (
                      <div key={i} className="flex justify-between text-xs">
                        <span style={{ color: C.textMuted }}>{new Date(t.at).toLocaleDateString()} — {t.label}</span>
                        <span style={{ color: t.amount < 0 ? C.success : C.text }}>{t.amount < 0 ? "-" : ""}{currency(Math.abs(t.amount))}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-between text-sm font-medium mb-3" style={{ borderTop: `1px solid ${C.border}`, paddingTop: 8, color: C.text }}>
                    <span>Balance</span><span>{currency(folio.balance)}</span>
                  </div>

                  <div className="flex gap-2 mb-3">
                    <button
                      onClick={() => printReceipt({
                        title: "Current bill (interim)",
                        meta: [{ label: "Room", value: selected.roomNumber }, { label: "Printed", value: new Date().toLocaleString() }],
                        lines: folio.charges.map((c) => ({ label: `${c.source} — ${c.description}`, value: currency(c.amount) })),
                        total: currency(folio.balance),
                        footer: "Interim bill — not a final receipt",
                      })}
                      className="flex-1 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1"
                      style={{ border: `1px solid ${C.border}`, color: C.textMuted }}
                    >
                      <Printer size={13} /> Print bill
                    </button>
                    <button onClick={() => extendStay(selected)} disabled={busy} className="flex-1 py-1.5 rounded-lg text-xs font-medium" style={{ border: `1px solid ${C.border}`, color: C.textMuted }}>
                      Extend stay
                    </button>
                  </div>

                  <div className="p-2.5 rounded-lg mb-3" style={{ background: C.bg }}>
                    <p style={{ color: C.textMuted }} className="text-xs font-medium mb-2">Record payment</p>
                    <input value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} type="number" placeholder="Amount (₦)" className="w-full px-2 py-1.5 rounded-md text-xs mb-2" style={{ border: `1px solid ${C.border}` }} />
                    <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="w-full px-2 py-1.5 rounded-md text-xs mb-2" style={{ border: `1px solid ${C.border}` }}>
                      <option value="cash">Cash</option><option value="card">Card</option><option value="transfer">Transfer</option>
                    </select>
                    <label className="flex items-center gap-2 mb-2 text-xs" style={{ color: C.textMuted }}>
                      <input type="checkbox" checked={printOnPayment} onChange={(e) => setPrintOnPayment(e.target.checked)} />
                      Print payment receipt
                    </label>
                    <button onClick={() => recordPayment(selected)} disabled={busy} className="w-full py-1.5 rounded-md text-xs font-medium text-white" style={{ background: C.accent, opacity: busy ? 0.7 : 1 }}>
                      Record payment
                    </button>
                  </div>
                </>
              )}

              {selected.status !== "occupied" ? (
                <button onClick={() => checkIn(selected)} disabled={busy} className="w-full py-2 rounded-lg text-sm font-medium text-white" style={{ background: C.accent, opacity: busy ? 0.7 : 1 }}>Check in</button>
              ) : (
                <>
                  <label className="flex items-center gap-2 mb-2 text-xs" style={{ color: C.textMuted }}>
                    <input type="checkbox" checked={printOnCheckout} onChange={(e) => setPrintOnCheckout(e.target.checked)} />
                    Print final bill on checkout
                  </label>
                  <button onClick={() => checkOut(selected)} disabled={busy} className="w-full py-2 rounded-lg text-sm font-medium text-white" style={{ background: C.text, opacity: busy ? 0.7 : 1 }}>Check out</button>
                </>
              )}
            </>
          )}
        </Panel>
      </div>

      <Panel title="Transaction history">
        {history.length === 0 ? (
          <p style={{ color: C.textMuted }} className="text-xs">No completed stays yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr style={{ color: C.textMuted }} className="text-left text-xs">
                <th className="font-medium pb-2">Guest</th><th className="font-medium pb-2">Room</th>
                <th className="font-medium pb-2">Checked in</th><th className="font-medium pb-2">Checked out</th><th></th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h._id}>
                  <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{h.guestName}</td>
                  <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{h.room?.roomNumber ?? ""}</td>
                  <td className="py-2" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{new Date(h.checkIn).toLocaleDateString()} · {h.checkedInBy?.name || "—"}</td>
                  <td className="py-2" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{h.actualCheckOut ? new Date(h.actualCheckOut).toLocaleDateString() : "—"} · {h.checkedOutBy?.name || "—"}</td>
                  <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}>
                    <button onClick={() => reprintPastBill(h)} className="flex items-center gap-1 text-xs" style={{ color: C.accent }}><Printer size={13} /> Reprint bill</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <CompanyBookingsPanel rooms={rooms} user={user} onChanged={load} />
    </div>
  );
}

/* ---------- Company / group bookings ---------- */
function CompanyBookingsPanel({ rooms, user, onChanged }) {
  const [companies, setCompanies] = useState([]);
  const [groupReservations, setGroupReservations] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [showNewCompany, setShowNewCompany] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newCompanyContact, setNewCompanyContact] = useState("");
  const [newCompanyPhone, setNewCompanyPhone] = useState("");

  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [checkInDate, setCheckInDate] = useState(new Date().toISOString().slice(0, 10));
  const [nights, setNights] = useState(1);
  const [bookingRows, setBookingRows] = useState([{ roomId: "", guestName: "" }]);

  const load = useCallback(() => {
    Promise.all([api.getCompanies(), api.getReservations()])
      .then(([c, res]) => { setCompanies(c); setGroupReservations(res.filter((r) => r.reservationType === "company")); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const groups = React.useMemo(() => {
    const byGroup = {};
    for (const r of groupReservations) {
      if (!byGroup[r.bookingGroupId]) byGroup[r.bookingGroupId] = { bookingGroupId: r.bookingGroupId, company: r.company, rooms: [] };
      byGroup[r.bookingGroupId].rooms.push(r);
    }
    return Object.values(byGroup);
  }, [groupReservations]);

  const addRow = () => setBookingRows((prev) => [...prev, { roomId: "", guestName: "" }]);
  const removeRow = (i) => setBookingRows((prev) => prev.filter((_, idx) => idx !== i));
  const updateRow = (i, field, value) => setBookingRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)));

  const createCompany = async () => {
    if (!newCompanyName) return;
    setBusy(true); setError("");
    try {
      const c = await api.createCompany({ name: newCompanyName, contactPerson: newCompanyContact, phone: newCompanyPhone });
      setCompanies((prev) => [...prev, c]);
      setSelectedCompanyId(c._id);
      setNewCompanyName(""); setNewCompanyContact(""); setNewCompanyPhone(""); setShowNewCompany(false);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const createGroupBooking = async () => {
    const validRows = bookingRows.filter((r) => r.roomId && r.guestName);
    if (!selectedCompanyId || validRows.length === 0) { setError("Select a company and at least one room with a guest name."); return; }
    setBusy(true); setError("");
    try {
      await api.createCompanyGroupBooking({
        companyId: selectedCompanyId, checkIn: checkInDate, nights,
        rooms: validRows.map((r) => ({ roomId: r.roomId, guestName: r.guestName, rateAgreed: rooms.find((room) => room._id === r.roomId)?.rate || 0 })),
      });
      setBookingRows([{ roomId: "", guestName: "" }]);
      load(); onChanged();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const checkInAll = async (bookingGroupId) => {
    setBusy(true); setError("");
    try { await api.checkInGroup(bookingGroupId); load(); onChanged(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const markNoShow = async (reservationId) => {
    if (!window.confirm("Mark this room as a no-show? A no-show fee will apply to the company.")) return;
    setBusy(true); setError("");
    try { await api.noShow(reservationId); load(); onChanged(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const printPaymentAdvice = async (bookingGroupId, { afterCheckout } = {}) => {
    try {
      const groupData = await api.getBookingGroup(bookingGroupId);
      const company = groupData.company;
      const lines = [];
      let total = 0;
      for (const { reservation, folio } of groupData.rooms) {
        if (!folio) continue;
        for (const c of folio.charges) {
          lines.push({ label: `Room ${reservation.room?.roomNumber ?? ""} — ${c.source}: ${c.description}`, value: currency(c.amount) });
          total += c.amount;
        }
        for (const p of folio.payments) total -= p.amount;
      }
      printReceipt({
        title: afterCheckout ? "Payment advice (final)" : "Payment advice (interim)",
        meta: [
          { label: "Company", value: company?.name || "—" },
          { label: "Contact", value: company?.contactPerson || "—" },
          { label: "Rooms", value: String(groupData.rooms.length) },
          { label: "Printed", value: new Date().toLocaleString() },
        ],
        lines,
        total: currency(total),
        footer: "Payment advice — settle per company billing terms. No-show charges apply per booking policy.",
      });
    } catch (e) { setError(e.message); }
  };

  const checkOutAll = async (bookingGroupId) => {
    setBusy(true); setError("");
    try {
      const result = await api.checkOutGroup(bookingGroupId);
      if (result.failed.length > 0) {
        setError(`${result.succeeded.length} room(s) checked out; ${result.failed.length} room(s) still have an outstanding balance and were not checked out.`);
      }
      load(); onChanged();
      await printPaymentAdvice(bookingGroupId, { afterCheckout: true });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Panel title="Company bookings">
      <ErrorBanner error={error} />

      <div className="space-y-3 mb-5">
        {groups.length === 0 && <p style={{ color: C.textMuted }} className="text-xs">No company bookings yet.</p>}
        {groups.map((g) => {
          const allBooked = g.rooms.every((r) => r.status === "booked");
          const anyCheckedIn = g.rooms.some((r) => r.status === "checked_in");
          const allCheckedOut = g.rooms.every((r) => r.status === "checked_out" || r.status === "cancelled");
          return (
            <div key={g.bookingGroupId} className="p-3 rounded-lg" style={{ border: `1px solid ${C.border}` }}>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Building2 size={14} color={C.accent} />
                  <span style={{ color: C.text }} className="text-sm font-medium">{g.company?.name || "Company"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => printPaymentAdvice(g.bookingGroupId)} className="flex items-center gap-1 text-xs" style={{ color: C.textMuted }}><Printer size={12} /> Payment advice</button>
                  {allBooked && <button onClick={() => checkInAll(g.bookingGroupId)} disabled={busy} className="px-2 py-1 rounded-md text-xs text-white" style={{ background: C.accent }}>Check in all</button>}
                  {anyCheckedIn && !allCheckedOut && <button onClick={() => checkOutAll(g.bookingGroupId)} disabled={busy} className="px-2 py-1 rounded-md text-xs text-white" style={{ background: C.text }}>Checkout all</button>}
                </div>
              </div>
              <div className="space-y-1">
                {g.rooms.map((r) => (
                  <div key={r._id} className="flex items-center justify-between text-xs">
                    <span style={{ color: C.textMuted }}>Room {r.room?.roomNumber ?? ""} — {r.guestName}</span>
                    <div className="flex items-center gap-2">
                      <Badge tone={r.status === "checked_in" ? "accent" : r.status === "checked_out" ? "success" : r.status === "cancelled" ? "danger" : "default"}>{r.noShow ? "no-show" : r.status.replace("_", " ")}</Badge>
                      {r.status === "booked" && <button onClick={() => markNoShow(r._id)} className="flex items-center gap-1" style={{ color: C.danger }}><XCircle size={12} /> No-show</button>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 14 }}>
        <p style={{ color: C.textMuted }} className="text-xs font-medium mb-2">New company booking</p>
        <div className="flex items-center gap-2 mb-3">
          <select value={selectedCompanyId} onChange={(e) => setSelectedCompanyId(e.target.value)} className="flex-1 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }}>
            <option value="">Select company</option>
            {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
          <button onClick={() => setShowNewCompany((v) => !v)} className="px-3 py-2 rounded-lg text-xs" style={{ border: `1px solid ${C.border}`, color: C.textMuted }}>
            {showNewCompany ? "Cancel" : "+ New company"}
          </button>
        </div>

        {showNewCompany && (
          <div className="grid grid-cols-3 gap-2 mb-3">
            <input value={newCompanyName} onChange={(e) => setNewCompanyName(e.target.value)} placeholder="Company name" className="px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
            <input value={newCompanyContact} onChange={(e) => setNewCompanyContact(e.target.value)} placeholder="Contact person" className="px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
            <div className="flex gap-2">
              <input value={newCompanyPhone} onChange={(e) => setNewCompanyPhone(e.target.value)} placeholder="Phone" className="flex-1 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
              <button onClick={createCompany} disabled={busy} className="px-3 py-2 rounded-lg text-xs text-white" style={{ background: C.accent }}>Add</button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 mb-3">
          <label style={{ color: C.textMuted }} className="text-xs">Check-in</label>
          <input type="date" value={checkInDate} onChange={(e) => setCheckInDate(e.target.value)} className="px-2 py-1.5 rounded-lg text-xs" style={{ border: `1px solid ${C.border}` }} />
          <label style={{ color: C.textMuted }} className="text-xs">Nights</label>
          <input type="number" min="1" value={nights} onChange={(e) => setNights(e.target.value)} className="w-16 px-2 py-1.5 rounded-lg text-xs" style={{ border: `1px solid ${C.border}` }} />
        </div>

        <div className="space-y-2 mb-3">
          {bookingRows.map((row, i) => (
            <div key={i} className="flex items-center gap-2">
              <select value={row.roomId} onChange={(e) => updateRow(i, "roomId", e.target.value)} className="flex-1 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }}>
                <option value="">Select room</option>
                {rooms.filter((r) => r.status === "vacant_clean").map((r) => <option key={r._id} value={r._id}>Room {r.roomNumber} · {r.type}</option>)}
              </select>
              <input value={row.guestName} onChange={(e) => updateRow(i, "guestName", e.target.value)} placeholder="Guest name" className="flex-1 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
              {bookingRows.length > 1 && <button onClick={() => removeRow(i)}><Trash2 size={14} color={C.danger} /></button>}
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <button onClick={addRow} className="px-3 py-2 rounded-lg text-xs" style={{ border: `1px solid ${C.border}`, color: C.textMuted }}>+ Add room</button>
          <button onClick={createGroupBooking} disabled={busy} className="flex-1 py-2 rounded-lg text-sm font-medium text-white" style={{ background: C.accent, opacity: busy ? 0.7 : 1 }}>Create booking</button>
        </div>
      </div>
    </Panel>
  );
}

/* ---------- Housekeeping ---------- */
function HousekeepingGate() {
  const [rooms, setRooms] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [dailyCleaning, setDailyCleaning] = useState([]);
  const [supplyLogs, setSupplyLogs] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // maintenance request form
  const [maintRoomId, setMaintRoomId] = useState("");
  const [maintIssue, setMaintIssue] = useState("");

  // room supply form
  const [supplyRoomId, setSupplyRoomId] = useState("");
  const [supplyItem, setSupplyItem] = useState("");
  const [supplyQty, setSupplyQty] = useState(1);

  const load = useCallback(() => {
    Promise.all([api.getRooms(), api.getTasks(), api.getDailyCleaningToday(), api.getRoomSupplies()])
      .then(([r, t, dc, sl]) => { setRooms(r); setTasks(t); setDailyCleaning(dc); setSupplyLogs(sl); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const markClean = async (roomId) => { try { await api.markRoomClean(roomId); load(); } catch (e) { setError(e.message); } };
  const resolveTask = async (id) => { try { await api.updateTask(id, "done"); load(); } catch (e) { setError(e.message); } };
  const advanceMaintenance = async (id, current) => {
    const next = current === "pending" ? "in_progress" : "done";
    try { await api.updateTask(id, next); load(); } catch (e) { setError(e.message); }
  };

  const generateDailyCleaning = async () => {
    setBusy(true); setError("");
    try { await api.generateDailyCleaning(); load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const fileMaintenance = async () => {
    if (!maintRoomId || !maintIssue) return;
    setBusy(true); setError("");
    try {
      await api.createTask({ roomId: maintRoomId, type: "maintenance", reportedIssue: maintIssue });
      setMaintRoomId(""); setMaintIssue(""); load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const logSupplies = async () => {
    if (!supplyRoomId || !supplyItem) return;
    setBusy(true); setError("");
    try {
      await api.logRoomSupplies({ roomId: supplyRoomId, items: [{ itemName: supplyItem, qty: Number(supplyQty) || 1 }] });
      setSupplyItem(""); setSupplyQty(1); load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const dirty = rooms.filter((r) => r.status === "vacant_dirty").length;
  const occupiedRooms = rooms.filter((r) => r.status === "occupied");
  const maintenanceTasks = tasks.filter((t) => t.type === "maintenance");
  const dailyDone = dailyCleaning.filter((t) => t.status === "done").length;

  return (
    <div className="space-y-5">
      <ErrorBanner error={error} />
      <div className="grid grid-cols-4 gap-4">
        <StatCard label="Awaiting cleaning" value={dirty} tone={dirty > 0 ? "warning" : "success"} />
        <StatCard label="Daily cleaning done" value={`${dailyDone}/${dailyCleaning.length}`} tone="accent" />
        <StatCard label="Open maintenance" value={maintenanceTasks.filter((t) => t.status !== "done").length} tone="warning" />
        <StatCard label="Total rooms" value={rooms.length} />
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="col-span-2">
          <Panel title="Room status">
            <div className="grid grid-cols-3 gap-2">
              {rooms.map((r) => (
                <div key={r._id} className="p-3 rounded-lg text-xs" style={{ border: `1px solid ${C.border}` }}>
                  <div style={{ color: C.text }} className="font-medium">Room {r.roomNumber}</div>
                  <div className="mb-2"><Badge tone={r.status === "vacant_dirty" ? "warning" : "success"}>{r.status.replace("_", " ")}</Badge></div>
                  {r.lastCleanedBy && <div style={{ color: C.textMuted }} className="mb-2">Last cleaned by {r.lastCleanedBy.name}</div>}
                  {r.status === "vacant_dirty" && <button onClick={() => markClean(r._id)} className="flex items-center gap-1 text-xs" style={{ color: C.success }}><CheckCircle2 size={13} /> Mark clean</button>}
                </div>
              ))}
            </div>
          </Panel>
        </div>
        <Panel title="Transactions">
          <div className="space-y-2">
            {tasks.length === 0 && <p style={{ color: C.textMuted }} className="text-xs">No tasks.</p>}
            {tasks.map((t) => (
              <div key={t._id} className="text-sm p-2 rounded-lg" style={{ background: C.bg, opacity: t.status === "done" ? 0.5 : 1 }}>
                <div className="flex items-center justify-between">
                  <span style={{ color: C.text }}>Room {t.room?.roomNumber ?? ""} — {t.type.replace("_", " ")}</span>
                  {t.status !== "done" && <button onClick={() => resolveTask(t._id)}><CheckCircle2 size={15} color={C.success} /></button>}
                </div>
                <div style={{ color: C.textMuted }} className="text-xs mt-0.5">
                  {t.status === "done" ? `Resolved by ${t.resolvedBy?.name || "—"}` : "Pending"}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="Daily routine room cleaning">
        <div className="flex items-center justify-between mb-3">
          <p style={{ color: C.textMuted }} className="text-xs">Generates one cleaning task per occupied room for today. Safe to click more than once — already-covered rooms are skipped.</p>
          <button onClick={generateDailyCleaning} disabled={busy} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white flex-shrink-0" style={{ background: C.accent, opacity: busy ? 0.7 : 1 }}>
            <CalendarCheck2 size={13} /> Generate today's cleaning
          </button>
        </div>
        {dailyCleaning.length === 0 ? (
          <p style={{ color: C.textMuted }} className="text-xs">No routine cleaning generated yet today.</p>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {dailyCleaning.map((t) => (
              <div key={t._id} className="p-2.5 rounded-lg text-xs" style={{ border: `1px solid ${C.border}`, opacity: t.status === "done" ? 0.5 : 1 }}>
                <div style={{ color: C.text }} className="font-medium mb-1">Room {t.room?.roomNumber ?? ""}</div>
                {t.status === "done" ? (
                  <Badge tone="success">Done · {t.resolvedBy?.name || "—"}</Badge>
                ) : (
                  <button onClick={() => resolveTask(t._id)} className="flex items-center gap-1" style={{ color: C.success }}><CheckCircle2 size={13} /> Mark done</button>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-2 gap-4">
        <Panel title="Maintenance requests">
          <div className="space-y-2 mb-4 max-h-48 overflow-auto">
            {maintenanceTasks.length === 0 && <p style={{ color: C.textMuted }} className="text-xs">No maintenance requests.</p>}
            {maintenanceTasks.map((t) => (
              <div key={t._id} className="p-2.5 rounded-lg text-xs" style={{ border: `1px solid ${C.border}` }}>
                <div className="flex items-center justify-between mb-1">
                  <span style={{ color: C.text }} className="font-medium">Room {t.room?.roomNumber ?? ""}</span>
                  <Badge tone={t.status === "done" ? "success" : t.status === "in_progress" ? "accent" : "warning"}>{t.status.replace("_", " ")}</Badge>
                </div>
                <p style={{ color: C.textMuted }} className="mb-1">{t.reportedIssue}</p>
                <p style={{ color: C.textMuted }}>Reported by {t.reportedBy?.name || "—"}{t.status === "done" ? ` · Resolved by ${t.resolvedBy?.name || "—"}` : ""}</p>
                {t.status !== "done" && (
                  <button onClick={() => advanceMaintenance(t._id, t.status)} className="mt-1 px-2 py-1 rounded-md text-xs" style={{ border: `1px solid ${C.border}` }}>
                    {t.status === "pending" ? "Start work" : "Mark resolved"}
                  </button>
                )}
              </div>
            ))}
          </div>
          <p style={{ color: C.textMuted }} className="text-xs font-medium mb-2">File a new request</p>
          <select value={maintRoomId} onChange={(e) => setMaintRoomId(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-2" style={{ border: `1px solid ${C.border}` }}>
            <option value="">Select room</option>
            {rooms.map((r) => <option key={r._id} value={r._id}>Room {r.roomNumber}</option>)}
          </select>
          <textarea value={maintIssue} onChange={(e) => setMaintIssue(e.target.value)} placeholder="Describe the issue" className="w-full px-2 py-2 rounded-lg text-sm mb-2" style={{ border: `1px solid ${C.border}`, minHeight: 50 }} />
          <button onClick={fileMaintenance} disabled={busy} className="w-full py-2 rounded-lg text-sm font-medium text-white flex items-center justify-center gap-1" style={{ background: C.warning, opacity: busy ? 0.7 : 1 }}>
            <Wrench size={14} /> File request
          </button>
        </Panel>

        <Panel title="Complimentary room accessories">
          <div className="space-y-1.5 mb-4 max-h-48 overflow-auto">
            {supplyLogs.length === 0 && <p style={{ color: C.textMuted }} className="text-xs">No supply records yet.</p>}
            {supplyLogs.map((l) => (
              <div key={l._id} className="flex justify-between text-xs py-1" style={{ borderBottom: `1px solid ${C.border}` }}>
                <span style={{ color: C.text }}>Room {l.room?.roomNumber ?? ""} — {l.items.map((i) => `${i.qty}x ${i.itemName}`).join(", ")}</span>
                <span style={{ color: C.textMuted }}>{l.loggedBy?.name || "—"}</span>
              </div>
            ))}
          </div>
          <p style={{ color: C.textMuted }} className="text-xs font-medium mb-2">Log restocked items</p>
          <select value={supplyRoomId} onChange={(e) => setSupplyRoomId(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-2" style={{ border: `1px solid ${C.border}` }}>
            <option value="">Select room</option>
            {occupiedRooms.map((r) => <option key={r._id} value={r._id}>Room {r.roomNumber}</option>)}
          </select>
          <div className="flex gap-2 mb-2">
            <input value={supplyItem} onChange={(e) => setSupplyItem(e.target.value)} placeholder="e.g. Bottled water" className="flex-1 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
            <input value={supplyQty} onChange={(e) => setSupplyQty(e.target.value)} type="number" min="1" className="w-16 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          </div>
          <button onClick={logSupplies} disabled={busy} className="w-full py-2 rounded-lg text-sm font-medium text-white flex items-center justify-center gap-1" style={{ background: C.accent, opacity: busy ? 0.7 : 1 }}>
            <Droplet size={14} /> Log restock
          </button>
        </Panel>
      </div>
    </div>
  );
}

/* ---------- Laundry ---------- */
function LaundryGate({ user }) {
  const [rooms, setRooms] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [kind, setKind] = useState("guest");
  const [roomId, setRoomId] = useState("");
  const [cart, setCart] = useState([]); // [{item, qty, price}]
  const [itemName, setItemName] = useState("");
  const [itemQty, setItemQty] = useState(1);
  const [itemPrice, setItemPrice] = useState("");
  const [printOnCreate, setPrintOnCreate] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    Promise.all([api.getRooms(), api.getTickets()]).then(([r, t]) => { setRooms(r); setTickets(t); }).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const printTicketTag = (ticket, roomNumber) => {
    printReceipt({
      title: "Laundry ticket",
      meta: [
        { label: "Ticket", value: ticket._id?.slice(-6).toUpperCase() || "—" },
        { label: "Type", value: ticket.kind === "guest" ? `Guest — Room ${roomNumber ?? ""}` : "Internal (housekeeping)" },
        { label: "Logged by", value: user?.name || "—" },
        { label: "Date", value: new Date(ticket.createdAt || Date.now()).toLocaleString() },
      ],
      lines: ticket.items.map((i) => ({ label: `${i.qty}x ${i.item}`, value: i.price ? currency(i.qty * i.price) : "" })),
      total: currency(ticket.chargeAmount || 0),
      footer: ticket.kind === "guest" ? "Charged to room folio" : "Internal load — no charge",
    });
  };

  const addLineItem = () => {
    if (!itemName) return;
    setCart((prev) => [...prev, { item: itemName, qty: Number(itemQty) || 1, price: kind === "guest" ? Number(itemPrice) || 0 : 0 }]);
    setItemName(""); setItemQty(1); setItemPrice("");
  };
  const removeLineItem = (idx) => setCart((prev) => prev.filter((_, i) => i !== idx));
  const cartTotal = cart.reduce((s, i) => s + i.qty * i.price, 0);

  const createTicket = async () => {
    if (cart.length === 0) return;
    setBusy(true); setError("");
    try {
      const ticket = await api.createTicket({ kind, roomId: kind === "guest" ? roomId : undefined, items: cart });
      const roomNumber = rooms.find((r) => r._id === roomId)?.roomNumber;
      if (printOnCreate) printTicketTag(ticket, roomNumber);
      setCart([]); setRoomId("");
      load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const advance = async (t) => {
    const order = ["received", "washing", "ready", "delivered"];
    const next = order[Math.min(order.indexOf(t.status) + 1, order.length - 1)];
    try { await api.updateTicket(t._id, next); load(); } catch (e) { setError(e.message); }
  };

  return (
    <div className="space-y-5">
      <ErrorBanner error={error} />
      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Active tickets" value={tickets.filter((t) => t.status !== "delivered").length} tone="accent" />
        <StatCard label="Guest charges (open)" value={currency(tickets.filter((t) => t.kind === "guest").reduce((s, t) => s + (t.chargeAmount || 0), 0))} />
        <StatCard label="Internal loads" value={tickets.filter((t) => t.kind === "internal").length} />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <div className="col-span-2">
          <Panel title="Transactions">
            <div className="space-y-2">
              {tickets.length === 0 && <p style={{ color: C.textMuted }} className="text-xs">No tickets yet.</p>}
              {tickets.map((t) => (
                <div key={t._id} className="flex items-center justify-between p-2.5 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }}>
                  <div>
                    <div style={{ color: C.text }} className="font-medium">{t.kind === "guest" ? `Room ${t.room?.roomNumber ?? ""}` : "Internal — housekeeping"}</div>
                    <div style={{ color: C.textMuted }} className="text-xs">{t.items.map((i) => `${i.qty}x ${i.item}`).join(", ")}</div>
                    <div style={{ color: C.textMuted }} className="text-xs">Logged by {t.createdBy?.name || "—"}{t.lastUpdatedBy ? ` · updated by ${t.lastUpdatedBy.name}` : ""}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    {t.chargeAmount > 0 && <span style={{ color: C.textMuted }} className="text-xs">{currency(t.chargeAmount)}</span>}
                    <Badge tone="accent">{t.status}</Badge>
                    <button onClick={() => printTicketTag(t, t.room?.roomNumber)} title="Reprint ticket"><Printer size={13} color={C.textMuted} /></button>
                    {t.status !== "delivered" && <button onClick={() => advance(t)} className="px-2 py-1 rounded-md text-xs" style={{ border: `1px solid ${C.border}` }}>Next</button>}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
        <Panel title="New ticket">
          <select value={kind} onChange={(e) => { setKind(e.target.value); setCart([]); }} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }}>
            <option value="guest">Guest laundry</option><option value="internal">Internal (housekeeping linen)</option>
          </select>
          {kind === "guest" && (
            <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }}>
              <option value="">Select room</option>
              {rooms.filter((r) => r.status === "occupied").map((r) => <option key={r._id} value={r._id}>Room {r.roomNumber}</option>)}
            </select>
          )}

          <p style={{ color: C.textMuted }} className="text-xs font-medium mb-1.5">Add items</p>
          <input value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="e.g. Shirts" className="w-full px-2 py-2 rounded-lg text-sm mb-2" style={{ border: `1px solid ${C.border}` }} />
          <div className="flex gap-2 mb-2">
            <input value={itemQty} onChange={(e) => setItemQty(e.target.value)} type="number" min="1" placeholder="Qty" className="w-full px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
            {kind === "guest" && <input value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} type="number" placeholder="Price/item (₦)" className="w-full px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />}
          </div>
          <button onClick={addLineItem} className="w-full py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1 mb-3" style={{ border: `1px solid ${C.border}`, color: C.textMuted }}>
            <Plus size={13} /> Add item to ticket
          </button>

          {cart.length > 0 && (
            <div className="space-y-1.5 mb-3">
              {cart.map((c, i) => (
                <div key={i} className="flex items-center justify-between text-xs">
                  <span style={{ color: C.text }}>{c.qty}x {c.item}</span>
                  <div className="flex items-center gap-2">
                    {c.price > 0 && <span style={{ color: C.textMuted }}>{currency(c.qty * c.price)}</span>}
                    <button onClick={() => removeLineItem(i)}><Trash2 size={12} color={C.danger} /></button>
                  </div>
                </div>
              ))}
              {kind === "guest" && (
                <div className="flex justify-between text-sm font-medium" style={{ borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
                  <span>Total</span><span>{currency(cartTotal)}</span>
                </div>
              )}
            </div>
          )}

          <label className="flex items-center gap-2 mb-3 text-xs" style={{ color: C.textMuted }}>
            <input type="checkbox" checked={printOnCreate} onChange={(e) => setPrintOnCreate(e.target.checked)} />
            Print ticket on creation
          </label>
          <button onClick={createTicket} disabled={busy || cart.length === 0} className="w-full py-2 rounded-lg text-sm font-medium text-white flex items-center justify-center gap-1" style={{ background: C.accent, opacity: busy || cart.length === 0 ? 0.7 : 1 }}>
            <Plus size={14} /> Create ticket
          </button>
        </Panel>
      </div>
    </div>
  );
}

/* ---------- Power & Generator ---------- */
function PowerGate() {
  const [logs, setLogs] = useState([]);
  const [litres, setLitres] = useState(""); const [cost, setCost] = useState(""); const [runtime, setRuntime] = useState("");
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);

  const load = useCallback(() => { api.getGeneratorLogs().then(setLogs).catch((e) => setError(e.message)); }, []);
  useEffect(load, [load]);

  const totalSpend = logs.reduce((s, l) => s + l.dieselPurchasedLitres * l.costPerLitre, 0);
  const avgConsumption = logs.length ? (logs.reduce((s, l) => s + l.dieselPurchasedLitres / l.runtimeHours, 0) / logs.length).toFixed(1) : 0;

  const addLog = async () => {
    if (!litres || !cost || !runtime) return;
    setBusy(true); setError("");
    try {
      await api.createGeneratorLog({ dieselPurchasedLitres: Number(litres), costPerLitre: Number(cost), runtimeHours: Number(runtime) });
      setLitres(""); setCost(""); setRuntime(""); load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <ErrorBanner error={error} />
      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Total diesel spend" value={currency(totalSpend)} />
        <StatCard label="Avg. consumption" value={`${avgConsumption} L/hr`} tone="accent" />
        <StatCard label="Logs recorded" value={logs.length} />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <div className="col-span-2">
          <Panel title="Transactions">
            <table className="w-full text-sm">
              <thead><tr style={{ color: C.textMuted }} className="text-left text-xs"><th className="font-medium pb-2">Date</th><th className="font-medium pb-2">Litres</th><th className="font-medium pb-2">Runtime</th><th className="font-medium pb-2">Cost</th><th className="font-medium pb-2">Logged by</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l._id}>
                    <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{new Date(l.date).toLocaleDateString()}</td>
                    <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{l.dieselPurchasedLitres}L</td>
                    <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{l.runtimeHours} hrs</td>
                    <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{currency(l.dieselPurchasedLitres * l.costPerLitre)}</td>
                    <td className="py-2" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{l.loggedBy?.name || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
        <Panel title="New log entry">
          <label style={{ color: C.textMuted }} className="text-xs block mb-1">Diesel purchased (litres)</label>
          <input value={litres} onChange={(e) => setLitres(e.target.value)} type="number" className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }} />
          <label style={{ color: C.textMuted }} className="text-xs block mb-1">Cost per litre (₦)</label>
          <input value={cost} onChange={(e) => setCost(e.target.value)} type="number" className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }} />
          <label style={{ color: C.textMuted }} className="text-xs block mb-1">Runtime (hours)</label>
          <input value={runtime} onChange={(e) => setRuntime(e.target.value)} type="number" className="w-full px-2 py-2 rounded-lg text-sm mb-4" style={{ border: `1px solid ${C.border}` }} />
          <button onClick={addLog} disabled={busy} className="w-full py-2 rounded-lg text-sm font-medium text-white" style={{ background: C.accent, opacity: busy ? 0.7 : 1 }}>{busy ? "Saving…" : "Save log"}</button>
        </Panel>
      </div>
    </div>
  );
}

/* ---------- Inventory (supervisor) ---------- */
function InventoryGate() {
  const GATES_WITH_INVENTORY = [
    { key: "bar", label: "Bar" }, { key: "kitchen", label: "Kitchen" }, { key: "housekeeping", label: "Housekeeping" },
  ];
  const [storeItems, setStoreItems] = useState([]);
  const [gateFilter, setGateFilter] = useState("bar");
  const [gateItems, setGateItems] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // new store item form
  const [newName, setNewName] = useState(""); const [newUnit, setNewUnit] = useState("unit");
  const [newQty, setNewQty] = useState(""); const [newCost, setNewCost] = useState(""); const [newReorder, setNewReorder] = useState("");

  // transfer form (per store item, keyed by id)
  const [transferState, setTransferState] = useState({}); // { [storeItemId]: {gate, qty, sellPrice} }

  // new gate item form
  const [giName, setGiName] = useState(""); const [giUnit, setGiUnit] = useState("unit");
  const [giQty, setGiQty] = useState(""); const [giCost, setGiCost] = useState(""); const [giSell, setGiSell] = useState(""); const [giReorder, setGiReorder] = useState("");

  const load = useCallback(() => {
    Promise.all([api.getStoreItems(), api.getAllGateInventory(gateFilter)])
      .then(([s, g]) => { setStoreItems(s); setGateItems(g); })
      .catch((e) => setError(e.message));
  }, [gateFilter]);
  useEffect(load, [load]);

  const addStoreItem = async () => {
    if (!newName) return;
    setBusy(true); setError("");
    try {
      await api.createStoreItem({ name: newName, unit: newUnit, quantity: Number(newQty) || 0, costPrice: Number(newCost) || 0, reorderLevel: Number(newReorder) || 0 });
      setNewName(""); setNewQty(""); setNewCost(""); setNewReorder("");
      load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const adjustStoreQty = async (item, delta) => {
    try { await api.updateStoreItem(item._id, { quantity: Math.max(0, item.quantity + delta) }); load(); } catch (e) { setError(e.message); }
  };

  const deleteStore = async (id) => {
    if (!window.confirm("Remove this store item?")) return;
    try { await api.deleteStoreItem(id); load(); } catch (e) { setError(e.message); }
  };

  const doTransfer = async (item) => {
    const t = transferState[item._id] || {};
    const qty = Number(t.qty);
    if (!qty || qty <= 0 || !t.gate) { setError("Choose a front and a positive quantity to transfer."); return; }
    setBusy(true); setError("");
    try {
      await api.transferStock(item._id, { gate: t.gate, quantity: qty, sellPrice: t.sellPrice ? Number(t.sellPrice) : undefined });
      setTransferState((prev) => ({ ...prev, [item._id]: {} }));
      load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const addGateItem = async () => {
    if (!giName) return;
    setBusy(true); setError("");
    try {
      await api.createGateItem({ gate: gateFilter, itemName: giName, unit: giUnit, quantitySKU: Number(giQty) || 0, costPrice: Number(giCost) || 0, sellPrice: Number(giSell) || 0, reorderLevel: Number(giReorder) || 0 });
      setGiName(""); setGiQty(""); setGiCost(""); setGiSell(""); setGiReorder("");
      load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const updateGatePrice = async (item, field, value) => {
    try { await api.updateGateItem(item._id, { [field]: Number(value) || 0 }); load(); } catch (e) { setError(e.message); }
  };

  const deleteGate = async (id) => {
    if (!window.confirm("Remove this item from the front?")) return;
    try { await api.deleteGateItem(id); load(); } catch (e) { setError(e.message); }
  };

  return (
    <div className="space-y-5">
      <ErrorBanner error={error} />
      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Store items" value={storeItems.length} />
        <StatCard label="Low stock (store)" value={storeItems.filter((i) => i.quantity <= i.reorderLevel).length} tone="warning" />
        <StatCard label="Items at this front" value={gateItems.length} tone="accent" />
      </div>

      <Panel title="Central store">
        <table className="w-full text-sm mb-4">
          <thead><tr style={{ color: C.textMuted }} className="text-left text-xs"><th className="font-medium pb-2">Item</th><th className="font-medium pb-2">Stock</th><th className="font-medium pb-2">Cost</th><th className="font-medium pb-2">Transfer to front</th><th></th></tr></thead>
          <tbody>
            {storeItems.map((item) => {
              const t = transferState[item._id] || {};
              const low = item.quantity <= item.reorderLevel;
              return (
                <tr key={item._id}>
                  <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{item.name}</td>
                  <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}>
                    <span style={{ color: low ? C.danger : C.text }}>{item.quantity} {item.unit}</span>
                    <button onClick={() => adjustStoreQty(item, 10)} className="ml-2 text-xs" style={{ color: C.accent }}>+10</button>
                  </td>
                  <td className="py-2" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{currency(item.costPrice)}</td>
                  <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}>
                    <div className="flex items-center gap-1.5">
                      <select value={t.gate || ""} onChange={(e) => setTransferState((p) => ({ ...p, [item._id]: { ...t, gate: e.target.value } }))} className="px-1.5 py-1 rounded-md text-xs" style={{ border: `1px solid ${C.border}` }}>
                        <option value="">Front…</option>
                        {GATES_WITH_INVENTORY.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                      </select>
                      <input value={t.qty || ""} onChange={(e) => setTransferState((p) => ({ ...p, [item._id]: { ...t, qty: e.target.value } }))} placeholder="Qty" type="number" className="w-16 px-1.5 py-1 rounded-md text-xs" style={{ border: `1px solid ${C.border}` }} />
                      <input value={t.sellPrice || ""} onChange={(e) => setTransferState((p) => ({ ...p, [item._id]: { ...t, sellPrice: e.target.value } }))} placeholder="Sell ₦" type="number" className="w-20 px-1.5 py-1 rounded-md text-xs" style={{ border: `1px solid ${C.border}` }} />
                      <button onClick={() => doTransfer(item)} disabled={busy} title="Transfer"><ArrowRightLeft size={14} color={C.accent} /></button>
                    </div>
                  </td>
                  <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}><button onClick={() => deleteStore(item._id)}><Trash2 size={13} color={C.danger} /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex items-end gap-2">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Item name" className="px-2 py-2 rounded-lg text-sm flex-1" style={{ border: `1px solid ${C.border}` }} />
          <input value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="Unit" className="w-20 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          <input value={newQty} onChange={(e) => setNewQty(e.target.value)} placeholder="Qty" type="number" className="w-20 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          <input value={newCost} onChange={(e) => setNewCost(e.target.value)} placeholder="Cost ₦" type="number" className="w-24 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          <input value={newReorder} onChange={(e) => setNewReorder(e.target.value)} placeholder="Reorder at" type="number" className="w-24 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          <button onClick={addStoreItem} disabled={busy} className="py-2 px-3 rounded-lg text-sm font-medium text-white flex items-center gap-1" style={{ background: C.accent }}><Plus size={14} /> Add</button>
        </div>
      </Panel>

      <Panel title="Front inventory">
        <div className="flex gap-2 mb-4">
          {GATES_WITH_INVENTORY.map((g) => (
            <button key={g.key} onClick={() => setGateFilter(g.key)} className="px-3 py-1.5 rounded-lg text-xs font-medium" style={{ background: gateFilter === g.key ? C.accent : C.bg, color: gateFilter === g.key ? "white" : C.textMuted }}>
              {g.label}
            </button>
          ))}
        </div>
        <table className="w-full text-sm mb-4">
          <thead><tr style={{ color: C.textMuted }} className="text-left text-xs"><th className="font-medium pb-2">Item</th><th className="font-medium pb-2">Stock</th><th className="font-medium pb-2">Cost</th><th className="font-medium pb-2">Sell price</th><th></th></tr></thead>
          <tbody>
            {gateItems.map((item) => (
              <tr key={item._id}>
                <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{item.itemName}</td>
                <td className="py-2" style={{ color: item.quantitySKU <= item.reorderLevel ? C.danger : C.text, borderTop: `1px solid ${C.border}` }}>{item.quantitySKU} {item.unit}</td>
                <td className="py-2" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{currency(item.costPrice)}</td>
                <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}>
                  <input
                    defaultValue={item.sellPrice}
                    type="number"
                    onBlur={(e) => e.target.value != item.sellPrice && updateGatePrice(item, "sellPrice", e.target.value)}
                    className="w-24 px-1.5 py-1 rounded-md text-xs"
                    style={{ border: `1px solid ${C.border}` }}
                  />
                </td>
                <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}><button onClick={() => deleteGate(item._id)}><Trash2 size={13} color={C.danger} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ color: C.textMuted }} className="text-xs font-medium mb-2">Add item directly to {GATES_WITH_INVENTORY.find((g) => g.key === gateFilter)?.label}</p>
        <div className="flex items-end gap-2">
          <input value={giName} onChange={(e) => setGiName(e.target.value)} placeholder="Item name" className="px-2 py-2 rounded-lg text-sm flex-1" style={{ border: `1px solid ${C.border}` }} />
          <input value={giUnit} onChange={(e) => setGiUnit(e.target.value)} placeholder="Unit" className="w-16 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          <input value={giQty} onChange={(e) => setGiQty(e.target.value)} placeholder="Qty" type="number" className="w-16 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          <input value={giCost} onChange={(e) => setGiCost(e.target.value)} placeholder="Cost ₦" type="number" className="w-20 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          <input value={giSell} onChange={(e) => setGiSell(e.target.value)} placeholder="Sell ₦" type="number" className="w-20 px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          <button onClick={addGateItem} disabled={busy} className="py-2 px-3 rounded-lg text-sm font-medium text-white flex items-center gap-1" style={{ background: C.accent }}><Plus size={14} /> Add</button>
        </div>
      </Panel>
    </div>
  );
}

/* ---------- Staff management (supervisor) ---------- */
const ROLE_OPTIONS = [
  "bar_attendant", "front_desk", "housekeeping", "laundry", "kitchen", "waitstaff", "engineering", "manager", "supervisor", "admin",
];
const GATE_OPTIONS = ["bar", "reception", "housekeeping", "laundry", "kitchen", "power"];

function StaffGate() {
  const [staff, setStaff] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [credentialNotice, setCredentialNotice] = useState(null); // { username, tempPassword }

  const [newUsername, setNewUsername] = useState(""); const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState("bar_attendant"); const [newGates, setNewGates] = useState([]);

  const [editingId, setEditingId] = useState(null);

  const load = useCallback(() => { api.getStaff().then(setStaff).catch((e) => setError(e.message)); }, []);
  useEffect(load, [load]);

  const toggleNewGate = (g) => setNewGates((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));

  const createStaff = async () => {
    if (!newUsername || !newName) return;
    setBusy(true); setError("");
    try {
      const result = await api.createStaff({ username: newUsername, name: newName, role: newRole, assignedGates: newGates });
      setCredentialNotice({ username: result.user.username, tempPassword: result.tempPassword });
      setNewUsername(""); setNewName(""); setNewRole("bar_attendant"); setNewGates([]);
      load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const updateStaffField = async (id, field, value) => {
    try { await api.updateStaff(id, { [field]: value }); load(); } catch (e) { setError(e.message); }
  };

  const toggleStaffGate = async (member, g) => {
    const gates = member.assignedGates.includes(g) ? member.assignedGates.filter((x) => x !== g) : [...member.assignedGates, g];
    await updateStaffField(member._id, "assignedGates", gates);
  };

  const resetPassword = async (member) => {
    if (!window.confirm(`Issue a new temporary password for ${member.name}?`)) return;
    setBusy(true); setError("");
    try {
      const result = await api.resetStaffPassword(member._id);
      setCredentialNotice({ username: result.user.username, tempPassword: result.tempPassword });
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <ErrorBanner error={error} />

      {credentialNotice && (
        <div className="p-4 rounded-lg" style={{ background: C.successSoft, border: `1px solid ${C.success}55` }}>
          <div className="flex items-start justify-between">
            <div>
              <p style={{ color: C.success }} className="text-sm font-semibold mb-1">Temporary credentials issued</p>
              <p style={{ color: C.text }} className="text-sm">Username: <strong>{credentialNotice.username}</strong> · Temporary password: <strong>{credentialNotice.tempPassword}</strong></p>
              <p style={{ color: C.textMuted }} className="text-xs mt-1">Share this with the staff member directly — it won't be shown again. They'll be required to set their own password on first sign-in.</p>
            </div>
            <button onClick={() => setCredentialNotice(null)} className="text-xs" style={{ color: C.textMuted }}>Dismiss</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Total staff" value={staff.length} />
        <StatCard label="Active" value={staff.filter((s) => s.active).length} tone="success" />
        <StatCard label="Awaiting password change" value={staff.filter((s) => s.mustChangePassword).length} tone="warning" />
      </div>

      <Panel title="Staff accounts">
        <table className="w-full text-sm mb-4">
          <thead><tr style={{ color: C.textMuted }} className="text-left text-xs"><th className="font-medium pb-2">Name</th><th className="font-medium pb-2">Username</th><th className="font-medium pb-2">Role</th><th className="font-medium pb-2">Gates</th><th className="font-medium pb-2">Active</th><th></th></tr></thead>
          <tbody>
            {staff.map((m) => (
              <tr key={m._id}>
                <td className="py-2" style={{ color: C.text, borderTop: `1px solid ${C.border}` }}>{m.name}</td>
                <td className="py-2" style={{ color: C.textMuted, borderTop: `1px solid ${C.border}` }}>{m.username}</td>
                <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}>
                  <select value={m.role} onChange={(e) => updateStaffField(m._id, "role", e.target.value)} className="px-1.5 py-1 rounded-md text-xs" style={{ border: `1px solid ${C.border}` }}>
                    {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}
                  </select>
                </td>
                <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}>
                  <div className="flex flex-wrap gap-1">
                    {GATE_OPTIONS.map((g) => (
                      <button key={g} onClick={() => toggleStaffGate(m, g)} className="px-1.5 py-0.5 rounded text-xs" style={{ background: m.assignedGates.includes(g) ? C.accentSoft : C.bg, color: m.assignedGates.includes(g) ? C.accent : C.textMuted }}>
                        {g}
                      </button>
                    ))}
                  </div>
                </td>
                <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}>
                  <input type="checkbox" checked={m.active} onChange={(e) => updateStaffField(m._id, "active", e.target.checked)} />
                </td>
                <td className="py-2" style={{ borderTop: `1px solid ${C.border}` }}>
                  <button onClick={() => resetPassword(m)} disabled={busy} title="Reset password" className="flex items-center gap-1 text-xs" style={{ color: C.accent }}>
                    <KeyRound size={13} /> Reset
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel title="Add staff member">
        <div className="grid grid-cols-2 gap-3 mb-3">
          <input value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="Username (e.g. j.smith)" className="px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Full name" className="px-2 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.border}` }} />
        </div>
        <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Role</label>
        <select value={newRole} onChange={(e) => setNewRole(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }}>
          {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}
        </select>
        <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Assigned gates</label>
        <div className="flex flex-wrap gap-2 mb-4">
          {GATE_OPTIONS.map((g) => (
            <button key={g} onClick={() => toggleNewGate(g)} className="px-2.5 py-1 rounded-lg text-xs" style={{ background: newGates.includes(g) ? C.accentSoft : C.bg, color: newGates.includes(g) ? C.accent : C.textMuted }}>
              {g}
            </button>
          ))}
        </div>
        <button onClick={createStaff} disabled={busy || !newUsername || !newName} className="py-2 px-4 rounded-lg text-sm font-medium text-white flex items-center gap-1" style={{ background: C.accent, opacity: busy || !newUsername || !newName ? 0.7 : 1 }}>
          <Plus size={14} /> Create staff account
        </button>
      </Panel>
    </div>
  );
}

/* ---------- My Account (self-service username/password) ---------- */
function MyAccountGate({ user, onUpdated }) {
  const [username, setUsername] = useState(user.username);
  const [name, setName] = useState(user.name);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");
  const [profileErr, setProfileErr] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState("");
  const [passwordErr, setPasswordErr] = useState("");

  const saveProfile = async () => {
    setSavingProfile(true); setProfileErr(""); setProfileMsg("");
    try {
      const updated = await api.updateMe({ username, name });
      onUpdated({ username: updated.username, name: updated.name });
      setProfileMsg("Saved.");
    } catch (e) { setProfileErr(e.message); } finally { setSavingProfile(false); }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setPasswordErr(""); setPasswordMsg("");
    if (newPassword.length < 6) { setPasswordErr("New password must be at least 6 characters."); return; }
    if (newPassword !== confirmPassword) { setPasswordErr("New password and confirmation don't match."); return; }
    setSavingPassword(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
      setPasswordMsg("Password changed.");
    } catch (e) { setPasswordErr(e.message); } finally { setSavingPassword(false); }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <Panel title="Login details">
          <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Username</label>
          <input value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }} />
          <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Display name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }} />
          {profileErr && <p style={{ color: C.danger }} className="text-xs mb-2">{profileErr}</p>}
          {profileMsg && <p style={{ color: C.success }} className="text-xs mb-2">{profileMsg}</p>}
          <button onClick={saveProfile} disabled={savingProfile} className="py-2 px-4 rounded-lg text-sm font-medium text-white" style={{ background: C.accent, opacity: savingProfile ? 0.7 : 1 }}>
            {savingProfile ? "Saving…" : "Save"}
          </button>
        </Panel>

        <Panel title="Change password">
          <form onSubmit={savePassword}>
            <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Current password</label>
            <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }} />
            <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">New password</label>
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }} />
            <label style={{ color: C.textMuted }} className="text-xs font-medium block mb-1">Confirm new password</label>
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full px-2 py-2 rounded-lg text-sm mb-3" style={{ border: `1px solid ${C.border}` }} />
            {passwordErr && <p style={{ color: C.danger }} className="text-xs mb-2">{passwordErr}</p>}
            {passwordMsg && <p style={{ color: C.success }} className="text-xs mb-2">{passwordMsg}</p>}
            <button type="submit" disabled={savingPassword} className="py-2 px-4 rounded-lg text-sm font-medium text-white" style={{ background: C.accent, opacity: savingPassword ? 0.7 : 1 }}>
              {savingPassword ? "Saving…" : "Change password"}
            </button>
          </form>
        </Panel>
      </div>
      <p style={{ color: C.textMuted }} className="text-xs">Role: {user.role.replace("_", " ")} · Gates: {user.effectiveGates?.join(", ") || "none"}</p>
    </div>
  );
}
