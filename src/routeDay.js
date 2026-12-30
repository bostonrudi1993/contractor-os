// ─── routeDay.js ─────────────────────────────────────────────────────────────
// The rules behind the FedEx Ground and Amazon pages, and the pay check for USPS too: who runs which route on a day, who is free, and
// what FedEx or Amazon should pay for the week. No screens here, so they are easy to check.
//
// FedEx routes are the saved ones in cos_routes, plus { area, driverId (usual driver), vehicle (usual truck) }.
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

export const drives = (p) => p.job !== "Helper" && p.job !== "Dispatcher";
export const freeOn = (drivers, date, dispatches, days) =>
  drivers.filter((p) => drives(p) && canWork(p, date, days) && !dispatches.some((d) => live(d) && d.date === date && eq(d.driverId, p.id)));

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

// ── What FedEx, Amazon or USPS should pay ──
export const RATES = [["fixed", "Fixed amount each week"], ["day", "For each route, each day"], ["stop", "For each stop"], ["pack", "For each package"], ["mile", "For each mile"], ["fuel", "Fuel, for each stop"]];
export const payWeek = (today, startsOn, back = 0) => {
  const start = addDays(weekStartOf(today, startsOn), -7 * back);
  return { start, end: addDays(start, 6) };
};
export function weekWork(dispatches, { start, end }) {
  const done = dispatches.filter((d) => live(d) && d.routeName && d.extra == null && d.status === "completed" && d.date >= start && d.date <= end);
  return { runs: done.length, stops: done.reduce((n, d) => n + count(d.stops), 0), packs: done.reduce((n, d) => n + count(d.packages), 0), miles: done.reduce((n, d) => n + count(d.miles), 0), empty: done.filter((d) => !count(d.stops)).length };
}
export function expectedPay(rates, { runs = 0, stops, packs, miles = 0, extras = [] }, extra = 0) {
  const times = { fixed: 1, day: runs, stop: stops, pack: packs, mile: miles, fuel: stops };
  const lines = RATES.filter(([k]) => rates[k] > 0).map(([k, label]) => ({ k, label, times: times[k], rate: rates[k], pay: Math.round(times[k] * rates[k] * 100 + 1e-6) }));
  extras.forEach((d) => lines.push({ k: d.id, label: d.label, pay: cents(d.extra) })); // USPS extra trips, each with its own price
  if (extra > 0) lines.push({ k: "extra", label: "Other pay you expected", pay: cents(extra) });
  return { lines, total: lines.reduce((n, l) => n + l.pay, 0) }; // in cents
}

// ── Amazon ──
// Amazon hands out new routes every morning, so they are not saved in cos_routes. Each one is a row in
// cos_dispatches for that day: { id: "route-<date>-<name>", routeName, wave: "09:40", stops, packages, help, ... }.
// An empty driverId means it still needs a driver.
// help: [{ driverId, name, stops }] is who took some of its stops.
export const STANDBY = "Standby";
export const dayRoutes = (dispatches, date) => dispatches.filter((d) => live(d) && d.date === date && d.routeName)
  .sort((a, b) => (a.wave || "99").localeCompare(b.wave || "99") || a.routeName.localeCompare(b.routeName, "en", { numeric: true }));

const noDriver = (d) => ({ ...d, driverId: "", driverName: "", vehicleName: "", status: "assigned" });

// Adds routes to a day, or updates the ones already there. An empty value never wipes a filled one.
export function addRoutes(dispatches, date, list) {
  return list.reduce((all, { name, wave, stops, packages, ...rest }) => {
    const filled = Object.fromEntries(Object.entries({ wave, stops, packages }).filter(([, v]) => v !== "" && v != null));
    const now = dayRoutes(all, date).find((d) => d.routeName.toLowerCase() === name.toLowerCase());
    if (now) return all.map((d) => (d === now ? { ...d, ...filled } : d));
    const base = `route-${date}-${name}`;
    let id = base;
    for (let n = 2; all.some((d) => d.id === id); n++) id = `${base}-${n}`;
    return [...all, { id, date, driverId: "", driverName: "", routeName: name, vehicleName: "", wave: "", stops: "", packages: "", miles: "", status: "assigned", help: [], origin: "", destination: "", pickupTime: "", notes: "", createdDate: date, ...filled, ...rest }];
  }, dispatches);
}

// Like setRoute, but a route that loses its driver stays on the list, with its stops.
export function giveRoute(dispatches, date, route, driver, details) {
  const now = runOn(dispatches, date, route);
  if (!now) return dispatches;
  return dispatches.map((d) => {
    if (d !== now) return driver && live(d) && d.date === date && d.routeName && eq(d.driverId, driver.id) && d.status !== "completed" ? noDriver(d) : d;
    if (!driver) return { ...noDriver(d), ...details, vehicleName: "", status: "assigned" };
    return { ...d, driverId: driver.id, driverName: driver.name, ...details, help: (d.help || []).filter((h) => !eq(h.driverId, driver.id)) };
  });
}
export const callOut = (dispatches, date, id) => dispatches.map((d) => (live(d) && d.date === date && eq(d.driverId, id) && d.status !== "completed" ? noDriver(d) : d));

export const lastRouteDay = (dispatches, date) => dispatches.filter((d) => live(d) && d.routeName && d.date && d.date < date).map((d) => d.date).sort().pop() || null;
// The same routes on a new day, with the same drivers if they work that day. Stops are new every day, so they start empty.
export const copyRoutes = (dispatches, from, to, drivers, days) => addRoutes(dispatches, to, dayRoutes(dispatches, from).map((r) => {
  const driver = drivers.find((d) => eq(d.id, r.driverId) && canWork(d, to, days));
  return { name: r.routeName, wave: r.wave, ...(driver && { driverId: driver.id, driverName: driver.name, vehicleName: r.vehicleName || "" }) };
}));

// For pay: stops someone else took count for the person who took them.
export const withHelp = (dispatches) => dispatches.flatMap((d) => {
  if (!d.help?.length) return [d];
  const given = d.help.reduce((n, h) => n + count(h.stops), 0);
  return [{ ...d, stops: Math.max(0, count(d.stops) - given) || "" }, ...d.help.map((h) => ({ ...d, id: `${d.id}-help-${h.driverId}`, driverId: h.driverId, driverName: h.name, stops: h.stops, help: [] }))];
});

// Reads a pasted route list, one route per line: "CX12  9:40 AM  182 stops  301 packages". The order can change
// when the words are there. Without words, the first number is stops and the second is packages.
export function readRoutes(text) {
  const routes = [], skipped = [];
  text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
    let rest = line.replace(/(\d),(?=\d{3}\b)/g, "$1"), wave = "";
    rest = rest.replace(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?(?:m\b\.?)?/i, (_, h, m, ap) => {
      const hour = ap ? (Number(h) % 12) + (ap.toLowerCase() === "p" ? 12 : 0) : Number(h);
      if (hour < 24 && Number(m) < 60) wave = `${String(hour).padStart(2, "0")}:${m}`;
      return " ";
    });
    const said = (re) => { let n = ""; rest = rest.replace(re, (_, x) => { n = Number(x); return " "; }); return n; };
    let stops = said(/\b(\d+)\s*stops?\b/i), packages = said(/\b(\d+)\s*(?:packages?|pkgs?|parcels?)\b/i);
    const words = rest.split(/[\s,;|]+/).filter(Boolean);
    const name = words.find((w) => /^(?=.*[a-z])(?=.*\d)[a-z0-9_-]{2,20}$/i.test(w));
    if (!name) return skipped.push(line);
    const plain = words.filter((w) => /^\d+$/.test(w)).map(Number);
    if (stops === "" && plain.length) stops = plain.shift();
    if (packages === "" && plain.length) packages = plain.shift();
    const again = routes.findIndex((r) => r.name.toLowerCase() === name.toLowerCase());
    const row = { name, wave, stops, packages };
    if (again >= 0) routes[again] = row; else routes.push(row);
  });
  return { routes, skipped };
}

// ── Amazon scorecard ──
// One row per week in cos_scorecard holds the company's numbers. These pages add
// people: { driverId: { dcr, pod, safety } } and talks: { driverId: "what was said" } to it.
export const SCORE_LIMITS = { dcr: 98.5, pod: 97, safety: 2 };
export const scoreRow = (data, { start, end }) => {
  const rows = data.filter((r) => r.week >= start && r.week <= end);
  return rows.find((r) => r.people) || rows[0] || null;
};
export function scoreWorries(s) {
  if (!s) return [];
  const off = (n) => Math.round((100 - n) * 100) / 100;
  return [s.dcr != null && s.dcr < SCORE_LIMITS.dcr && `${off(s.dcr)}% of packages not delivered`, s.pod != null && s.pod < SCORE_LIMITS.pod && `Photo missing on ${off(s.pod)}%`, s.safety >= SCORE_LIMITS.safety && `${s.safety} safety events`].filter(Boolean);
}
