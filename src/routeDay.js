// ─── routeDay.js ─────────────────────────────────────────────────────────────
// The rules behind the FedEx Ground pages: who runs which route on a day, who is free, and what
// FedEx should pay for the week. No screens here, so they are easy to check.
//
// Routes are the saved ones in cos_routes, plus { area, driverId (usual driver), vehicle (usual truck) }.
// A driver on a route for a day is one row in cos_dispatches:
//   { id: "crew-<date>-<driverId>", date, driverId, driverName, routeName, vehicleName, stops, packages, miles, status }
// A route with no row that day still needs a driver.
// ─────────────────────────────────────────────────────────────────────────────
import { addDays, cents, weekStartOf } from "./paySheet.js";
import { parseDay } from "./dates.js";

const eq = (a, b) => String(a) === String(b);
const live = (d) => d.status !== "cancelled";
const count = (x) => parseInt(x) || 0;

export const runOn = (dispatches, date, route) => dispatches.find((d) => live(d) && d.date === date && d.routeName === route);

// Days off are the ones already kept by Driver Schedule → Availability: { driverId: { 0: "Unavailable", ... } }.
export const worksOn = (scheduleData, id, weekday) => (scheduleData?.availability?.[id]?.[weekday] || "Available") === "Available";
export const isOut = (calloutLog, id, date) => calloutLog.some((c) => c.date === date && eq(c.driverId, id));
export const canWork = (driver, date, { scheduleData, calloutLog }) =>
  driver.status === "active" && worksOn(scheduleData, driver.id, parseDay(date).getDay()) && !isOut(calloutLog, driver.id, date);

export const freeOn = (drivers, date, dispatches, days) =>
  drivers.filter((p) => p.job !== "Helper" && canWork(p, date, days) && !dispatches.some((d) => live(d) && d.date === date && eq(d.driverId, p.id)));

// Puts one driver on a route for the day. Whoever had the route comes off it. A driver who was on
// another route is moved, unless they already finished that one: then they get a second run.
export function setRoute(dispatches, date, route, driver, details) {
  const now = runOn(dispatches, date, route);
  if (now && driver && eq(now.driverId, driver.id)) return dispatches.map((d) => (d === now ? { ...d, ...details } : d));
  const rest = dispatches.filter((d) => d !== now && !(driver && live(d) && d.date === date && eq(d.driverId, driver.id) && d.status !== "completed"));
  if (!driver) return rest;
  const base = `crew-${date}-${driver.id}`;
  let id = base;
  for (let n = 2; rest.some((d) => d.id === id); n++) id = `${base}-${n}`;
  return [{
    id, date, driverId: driver.id, driverName: driver.name, routeName: route, vehicleName: now?.vehicleName || "",
    stops: now?.stops || "", packages: now?.packages || "", miles: now?.miles || "", status: now?.status || "assigned",
    origin: "", destination: "", pickupTime: "", notes: "", createdDate: date, ...details,
  }, ...rest];
}

// Fills every open route with its usual driver, if that person works that day and is not on another route.
export const fillUsual = (dispatches, date, routes, drivers, days) => routes.reduce((list, r) => {
  const driver = drivers.find((d) => eq(d.id, r.driverId));
  const busy = driver && list.some((d) => live(d) && d.date === date && eq(d.driverId, driver.id));
  return !driver || busy || !canWork(driver, date, days) || runOn(list, date, r.name) ? list : setRoute(list, date, r.name, driver, { vehicleName: r.vehicle || "" });
}, dispatches);

// ── What FedEx should pay ──
export const FEDEX_WEEK_START = 6; // Saturday
export const RATES = [["fixed", "Fixed amount each week"], ["day", "For each route, each day"], ["stop", "For each stop"], ["pack", "For each package"], ["mile", "For each mile"], ["fuel", "Fuel, for each stop"]];
export const payWeek = (today, startsOn, back = 0) => {
  const start = addDays(weekStartOf(today, startsOn ?? FEDEX_WEEK_START), -7 * back);
  return { start, end: addDays(start, 6) };
};
export function weekWork(dispatches, { start, end }) {
  const done = dispatches.filter((d) => live(d) && d.routeName && d.status === "completed" && d.date >= start && d.date <= end);
  return { runs: done.length, stops: done.reduce((n, d) => n + count(d.stops), 0), packs: done.reduce((n, d) => n + count(d.packages), 0), miles: done.reduce((n, d) => n + count(d.miles), 0), empty: done.filter((d) => !count(d.stops)).length };
}
export function expectedPay(rates, { runs = 0, stops, packs, miles = 0 }, extra = 0) {
  const times = { fixed: 1, day: runs, stop: stops, pack: packs, mile: miles, fuel: stops };
  const lines = RATES.filter(([k]) => rates[k] > 0).map(([k, label]) => ({ k, label, times: times[k], rate: rates[k], pay: Math.round(times[k] * rates[k] * 100 + 1e-6) }));
  if (extra > 0) lines.push({ k: "extra", label: "Other pay you expected", pay: cents(extra) });
  return { lines, total: lines.reduce((n, l) => n + l.pay, 0) }; // in cents
}
