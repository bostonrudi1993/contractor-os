// ─── crew.js ─────────────────────────────────────────────────────────────────
// The rules behind the Today, People and Trucks pages. No screens here, so they are easy to check.
//
// A crew is not a new kind of data. Each person on a truck is one row in cos_dispatches:
//   { id: "crew-<date>-<driverId>", date, driverId, driverName, vehicleName, stops, status }
// One id per person per day means nobody can be on two trucks on the same day, and each person
// sees their own run on the driver page.
// ─────────────────────────────────────────────────────────────────────────────
import { cents, dayId, dayPay, planOf, planOfRow } from "./paySheet.js";

const eq = (a, b) => String(a) === String(b);
const live = (d) => d.status !== "cancelled";

export const crewOf = (dispatches, date, truck) => dispatches.filter((d) => live(d) && d.date === date && d.vehicleName === truck);

// What one truck is doing on one day.
export function runOf(dispatches, date, truck) {
  const rows = crewOf(dispatches, date, truck);
  const has = (s) => rows.some((r) => r.status === s);
  const status = has("issue") ? "issue" : has("in_progress") ? "in_progress" : has("assigned") ? "assigned" : rows.length ? "completed" : "assigned";
  return { rows, status, stops: Math.max(0, ...rows.map((r) => parseInt(r.stops) || 0)) };
}

// Puts exactly these people on the truck. Anyone who was on another truck that day is moved.
export function setCrew(dispatches, date, truck, people) {
  const now = runOf(dispatches, date, truck);
  const picked = (id) => people.some((p) => eq(p.id, id));
  const today = (d) => live(d) && d.date === date && d.vehicleName;
  const next = dispatches
    .filter((d) => !(today(d) && d.vehicleName === truck && !picked(d.driverId)))
    .map((d) => (today(d) && d.vehicleName !== truck && picked(d.driverId) ? { ...d, vehicleName: truck, stops: now.stops || "", status: now.status } : d));
  const missing = people.filter((p) => !next.some((d) => today(d) && eq(d.driverId, p.id)));
  return [...missing.map((p) => ({
    id: `crew-${date}-${p.id}`, date, driverId: p.id, driverName: p.name, vehicleName: truck, stops: now.stops || "",
    status: now.status, routeName: "", origin: "", destination: "", pickupTime: "", notes: "", createdDate: date,
  })), ...next];
}

export const setRun = (dispatches, date, truck, change) =>
  dispatches.map((d) => (live(d) && d.date === date && d.vehicleName === truck ? { ...d, ...change } : d));

// The last day before this one when someone was on one of these trucks.
export const lastCrewDay = (dispatches, date, trucks) =>
  dispatches.filter((d) => live(d) && d.date && d.date < date && trucks.includes(d.vehicleName)).map((d) => d.date).sort().pop() || null;

export function copyCrews(dispatches, from, to, trucks, people) {
  return trucks.reduce((list, truck) => {
    const crew = people.filter((p) => crewOf(dispatches, from, truck).some((r) => eq(r.driverId, p.id)));
    return crew.length ? setCrew(list, to, truck, crew) : list;
  }, dispatches);
}

// The runs someone finished on a day.
const finished = (dispatches, date, id, byRoute) => dispatches.filter((d) => d.date === date && eq(d.driverId, id) && (d.vehicleName || (byRoute && d.routeName)) && d.status === "completed");

// Pay days still on the sheet for people who no longer have a finished run that day. syncPayDays leaves
// these alone because a person typed or changed them, so the page asks what to do with them.
export const keptPay = (sheet, payroll, before, after, date, people, byRoute = false) =>
  sheet.filter((r) => r.type === "day" && r.date === date && cents(r.rate) > 0 && !(r.runId && payroll.some((p) => p.id === r.runId))
    && people.some((p) => eq(p.id, r.driverId) && finished(before, date, p.id, byRoute).length && !finished(after, date, p.id, byRoute).length));

// Keeps the pay sheet in step with runs marked Done. Only touches days it added itself:
// a day you typed, changed, or already paid is left alone.
// Pay that depends on stops is worked out from the run, and it follows the stops if those change later.
// byRoute: also count runs that have a route but no truck. byStops: this business type pays people by the stop.
export function syncPayDays(sheet, payroll, dispatches, date, people, byRoute = false, byStops = false) {
  const paid = (r) => r.runId && payroll.some((p) => p.id === r.runId);
  const done = (id) => finished(dispatches, date, id, byRoute);
  return people.reduce((list, p) => {
    const row = list.find((r) => r.type === "day" && r.date === date && eq(r.driverId, p.id));
    const untouched = row && row.autoRate != null && cents(row.rate) === cents(row.autoRate) && !row.note && !paid(row);
    const runs = done(p.id), was = row && planOfRow(row);
    const stops = runs.reduce((n, r) => n + (parseInt(r.stops) || 0), 0);
    if (runs.length && row && !(untouched && was.kind !== "day")) return list;
    if (runs.length && row && (stops || was.kind === "extra")) { // keep the rate that day already had
      const pay = dayPay(was, stops);
      return row.stops === stops ? list : list.map((r) => (r === row ? { ...r, ...pay, autoRate: pay.rate } : r));
    }
    if (runs.length && !row) {
      const plan = planOf(p, byStops);
      if (!(plan.rate > 0) || (plan.kind === "stop" ? !stops : p.payType !== "per_day")) return list;
      const pay = dayPay(plan, stops);
      return [...list, { id: dayId(p.id, date), type: "day", driverId: p.id, name: p.name, date, ...pay, note: "", runId: null, autoRate: pay.rate }];
    }
    return untouched ? list.filter((r) => r !== row) : list;
  }, sheet);
}

// ── Trucks ──
const newest = (rows, field) => rows.filter((r) => parseInt(r[field]) > 0).sort((a, b) => (a.date || "").localeCompare(b.date || "")).pop();

// Miles typed on the Trucks page win. Before that, use the newest reading logged anywhere.
export function truckMiles(truck, { odometer, fuelLog, maintenance }) {
  if (parseInt(truck.miles) >= 0) return parseInt(truck.miles);
  const mine = (list) => list.filter((r) => r.truckName === truck.name);
  const last = newest([
    ...mine(odometer).map((r) => ({ date: r.date, n: r.reading })),
    ...mine(fuelLog).map((r) => ({ date: r.date, n: r.odometer })),
    ...mine(maintenance).map((r) => ({ date: r.date, n: r.mileage })),
  ], "n");
  return last ? parseInt(last.n) : null;
}
export function nextService(truck, maintenance) {
  if (parseInt(truck.nextService) > 0) return parseInt(truck.nextService);
  const last = newest(maintenance.filter((m) => m.truckName === truck.name), "nextDueMiles");
  return last ? parseInt(last.nextDueMiles) : null;
}

// Logs and expenses point at a truck by its name, so a new name has to reach all of them.
export const renameIn = (list, field, from, to) => list.map((r) => (r[field] === from ? { ...r, [field]: to } : r));

// ── People ──
// License and medical dates live in the Compliance list. It is matched by id, or by name for older records.
export const papersOf = (person, compDrivers) =>
  compDrivers.find((c) => c.driverId != null && eq(c.driverId, person.id))
  || compDrivers.find((c) => c.driverId == null && (c.name || "").trim().toLowerCase() === (person.name || "").trim().toLowerCase());

export function setPapers(compliance, person, change) {
  const now = papersOf(person, compliance.drivers);
  const row = { ...(now || { id: `person-${person.id}`, cdlExpiry: "", medCardExpiry: "", mvrDue: "", drugTest: "", annualReview: "" }), driverId: person.id, name: person.name, ...change };
  return { ...compliance, drivers: now ? compliance.drivers.map((c) => (c === now || c.id === now.id ? row : c)) : [...compliance.drivers, row] };
}
