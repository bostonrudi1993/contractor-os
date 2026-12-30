// ─── tripDay.js ──────────────────────────────────────────────────────────────
// The rules behind the USPS pages: which mail trips run on a day, how late one was, and what is still
// owed on it. No screens here, so they are easy to check.
//
// The usual trips are saved in cos_routes: { name, origin, destination, leaves: "04:30", arrives, days: [1,2,3], miles, stops, driverId, vehicle }.
// One trip on one day is a row in cos_dispatches (id "trip-<date>-<name>"), with a copy of the plan and
//   { left, arrived, why: "usps" | "us" | "road", slip, slipPhoto, askBy, reply }
// An extra trip is only a row: { extra: 95, paper, paperPhoto }. One driver can run several trips a day.
// ─────────────────────────────────────────────────────────────────────────────
import { canWork, runOn } from "./routeDay.js";
import { parseDay, isoDate } from "./dates.js";

export const LATE_AFTER = 15; // minutes
const eq = (a, b) => String(a) === String(b);
const live = (d) => d.status !== "cancelled";
const mins = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
// Minutes from a to b. Handles trips that pass midnight.
export const between = (a, b) => ((mins(b) - mins(a) + 720 + 1440) % 1440) - 720;

export const isExtra = (d) => d.extra != null;
const plan = (r) => ({ origin: r.origin || "", destination: r.destination || "", leaves: r.leaves || "", arrives: r.arrives || "", miles: r.miles || "", stops: r.stops || "" });
export const runsOn = (route, date) => !route.days?.length || route.days.includes(parseDay(date).getDay());

// Every trip for the day in time order. run is empty until someone is put on it.
export function tripsOn(dispatches, date, routes) {
  const rows = dispatches.filter((d) => live(d) && d.date === date && d.routeName);
  const open = routes.filter((r) => runsOn(r, date) && !rows.some((d) => d.routeName === r.name)).map((r) => ({ name: r.name, route: r, run: null, ...plan(r) }));
  return [...rows.map((d) => ({ name: d.routeName, route: routes.find((r) => r.name === d.routeName) || null, run: d, ...plan(d) })), ...open]
    .sort((a, b) => (a.leaves || "99").localeCompare(b.leaves || "99") || a.name.localeCompare(b.name, "en", { numeric: true }));
}

const row = (date, name, base) => ({ id: `trip-${date}-${name}`, date, driverId: "", driverName: "", routeName: name, vehicleName: "", packages: "", status: "assigned", pickupTime: "", notes: "", createdDate: date, ...base });

// Saves a change to one trip on one day. driver: undefined keeps who is on it, null takes them off.
export function setTrip(dispatches, date, trip, driver, details = {}) {
  const now = runOn(dispatches, date, trip.name);
  const who = driver === undefined ? {} : driver ? { driverId: driver.id, driverName: driver.name } : { driverId: "", driverName: "" };
  const next = { ...(now || row(date, trip.name, plan(trip))), ...who, ...details };
  next.status = now?.status === "issue" && !next.arrived ? "issue" : next.arrived ? "completed" : next.left ? "in_progress" : "assigned";
  return now ? dispatches.map((d) => (d === now ? next : d)) : [next, ...dispatches];
}

export const fillTrips = (dispatches, date, routes, drivers, days) => routes.filter((r) => runsOn(r, date)).reduce((list, r) => {
  const driver = drivers.find((d) => eq(d.id, r.driverId));
  return !driver || !canWork(driver, date, days) || runOn(list, date, r.name)?.driverId ? list : setTrip(list, date, r, driver, { vehicleName: r.vehicle || "" });
}, dispatches);

// Takes someone off the trips they have not started.
export const tripCallOut = (dispatches, date, id) => dispatches.map((d) => (live(d) && d.date === date && eq(d.driverId, id) && !d.left ? { ...d, driverId: "", driverName: "" } : d));

export const extraName = (dispatches, date) => { for (let n = 1; ; n++) { const name = n === 1 ? "Extra trip" : `Extra trip ${n}`; if (!runOn(dispatches, date, name)) return name; } };
export const addExtra = (dispatches, date, own) => { const name = extraName(dispatches, date); return [row(date, name, { stops: "", ...own }), ...dispatches]; };

export const lateBy = (d) => (d.arrived && d.arrives ? between(d.arrives, d.arrived) : d.left && !d.arrived && d.leaves ? between(d.leaves, d.left) : 0);
export const isLate = (d) => lateBy(d) > LATE_AFTER;
export const lateText = (n) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} hr${n % 60 ? ` ${n % 60} min` : ""}`);
export const lateTrips = (dispatches) => dispatches.filter((d) => live(d) && d.routeName && d.arrived && isLate(d)).sort((a, b) => b.date.localeCompare(a.date) || (b.leaves || "").localeCompare(a.leaves || ""));
export function onTime(dispatches, since) {
  const all = dispatches.filter((d) => live(d) && d.arrived && d.arrives && d.date >= since), late = all.filter(isLate).length;
  return { all: all.length, late, percent: all.length ? Math.round(((all.length - late) / all.length) * 1000) / 10 : null };
}

// ── What USPS should pay ──
export function payMonth(today, back = 0) {
  const d = parseDay(today);
  return { start: isoDate(new Date(d.getFullYear(), d.getMonth() - back, 1, 12)), end: isoDate(new Date(d.getFullYear(), d.getMonth() - back + 1, 0, 12)) };
}
export const extrasIn = (dispatches, { start, end }) => dispatches.filter((d) => live(d) && isExtra(d) && d.arrived && d.date >= start && d.date <= end).sort((a, b) => a.date.localeCompare(b.date));
