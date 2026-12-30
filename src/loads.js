// ─── loads.js ────────────────────────────────────────────────────────────────
// The rules behind the owner-operator pages: where a load is, what the broker should pay for it, and
// what is left after the cost of the miles. No screens here, so they are easy to check.
//
// A load is one row in cos_dispatches, with id "load-<number>":
//   { date, pickupTime, toDate, toTime, origin, destination, miles, empty, extraStops, rate,
//     broker, brokerPhone, ref, cargo, driverId, vehicleName, free, waitRate, stopPay,
//     step: 0 to 5, at: { 1: "2026-12-30T08:05", ... }, waitPay, other, papers: [{ id, kind }], invoiceId }
// free, waitRate and stopPay are copied from the settings when the load is booked, because each rate sheet can differ.
// The bill is a normal row in cos_invoices, and each payment a row in cos_revenue with its invoiceId.
// "Billed" and "Paid" are read from the bill and never saved on the load, so the two can't disagree.
// Money is worked out in cents.
// ─────────────────────────────────────────────────────────────────────────────
import { cents } from "./paySheet.js";
import { daysSince, daysUntil } from "./dates.js";

export const STEPS = ["Booked", "At pickup", "Loaded", "At delivery", "Delivered", "Paperwork in", "Billed", "Paid"];
// Starting guesses. The owner changes them under "Your numbers".
export const RULES = { cost: 1.85, keep: null, free: 2, wait: 50, stop: null, days: 30 };
export const rulesOf = (settings) => ({ ...RULES, ...settings.loadRules });

const n = (v) => parseFloat(v) || 0;
export const isLoad = (d) => String(d.id).startsWith("load-");
export const loadsIn = (dispatches) => dispatches.filter((d) => isLoad(d) && d.status !== "cancelled");
export const allMiles = (l) => n(l.miles) + n(l.empty);

export function billOf(load, invoices, revenue) {
  const inv = load.invoiceId != null && invoices.find((i) => i.id === load.invoiceId && i.status !== "void");
  if (!inv) return null;
  const total = cents(inv.amount), paid = inv.status === "paid", payments = revenue.filter((r) => r.invoiceId === inv.id);
  // A bill marked paid on the older Invoices page has no payments saved, so count it as paid in full.
  const got = payments.length ? payments.reduce((s, r) => s + cents(r.amount), 0) : paid ? total : 0;
  return { inv, total, paid, payments, got, owed: paid ? 0 : Math.max(0, total - got), short: paid ? Math.max(0, total - got) : 0, late: !paid && inv.dueDate ? Math.max(0, daysSince(inv.dueDate)) : 0 };
}
export const stepOf = (load, bill) => (bill ? (bill.paid ? 7 : 6) : Math.min(5, load.step || 0));
const statusFor = (step) => (step >= 4 ? "completed" : step > 0 ? "in_progress" : "assigned");

export const stamp = (d = new Date()) => { const p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
// Moves a load to a step and saves the time, or takes it back and forgets the later times.
export function setStep(load, step, time = stamp()) {
  const at = Object.fromEntries(Object.entries(load.at || {}).map(([k, v]) => [k, +k > step ? "" : v]));
  return { ...load, step, status: statusFor(step), at: step > (load.step || 0) && step <= 4 ? { ...at, [step]: time } : at };
}

// Waiting at one stop. Free time starts at the appointment, or on arrival if that was later.
// Paid by the quarter hour, rounded down. Times are the phone's own clock.
export function waitAt(load, where, now = stamp()) {
  const [from, to, day, hour] = where === "pickup" ? [1, 2, load.date, load.pickupTime] : [3, 4, load.toDate, load.toTime];
  const came = load.at?.[from], left = load.at?.[to];
  if (!came) return null;
  const planned = day && hour ? `${day}T${hour}` : "", start = planned > came ? planned : came;
  const freeMinutes = n(load.free) * 60, minutes = Math.round((new Date(left || now) - new Date(start)) / 60000);
  const over = Math.max(0, minutes - freeMinutes), ends = stamp(new Date(new Date(start).getTime() + freeMinutes * 60000));
  return { came, left, over, ends, pay: Math.round((Math.floor(over / 15) / 4) * cents(load.waitRate)) };
}

// What the broker should pay, from the rate sheet and the times. A waiting amount typed on the bill wins.
export function shouldPay(load, now) {
  const stops = Math.round(n(load.extraStops) * cents(load.stopPay));
  const wait = load.waitPay != null && load.waitPay !== "" ? cents(load.waitPay) : ["pickup", "delivery"].reduce((s, k) => s + (waitAt(load, k, now)?.pay || 0), 0);
  const rate = cents(load.rate), other = cents(load.other);
  return { rate, stops, wait, other, total: rate + stops + wait + other };
}

// The owner's own numbers: what running these miles costs, and the price that also leaves what they want to keep.
export const costOf = (rules, miles) => Math.round(n(rules.cost) * miles * 100);
export const priceOf = (rules, miles, stops) => Math.round((n(rules.cost) + n(rules.keep)) * miles * 100) + Math.round(n(stops) * cents(rules.stop));

// Cost of a mile from the last 90 days of costs and delivered loads. Needs 1,000 miles to say anything.
export function costFromRecords(expenses, loads) {
  const recent = (d) => d && daysUntil(d) <= 0 && daysUntil(d) > -90;
  const miles = loads.filter((l) => l.step >= 4 && recent(deliveredOn(l))).reduce((s, l) => s + allMiles(l), 0);
  const spent = expenses.filter((e) => recent(e.date)).reduce((s, e) => s + n(e.amount), 0);
  return miles >= 1000 && spent > 0 ? Math.round((spent / miles) * 100) / 100 : null;
}

export const deliveredOn = (l) => l.at?.[4]?.slice(0, 10) || l.toDate || l.date;
export const place = (l) => [l.origin, l.destination].filter(Boolean).join(" to ");

// The loads to show first: every one under way, and the next booked one for each truck that has none under way.
export function nowAndNext(loads) {
  const open = loads.filter((l) => (l.step || 0) < 4).sort((a, b) => `${a.date}${a.pickupTime}`.localeCompare(`${b.date}${b.pickupTime}`));
  const truck = (l) => l.vehicleName || String(l.driverId || ""), going = open.filter((l) => l.step > 0), seen = new Set(going.map(truck));
  const first = open.filter((l) => !l.step && !seen.has(truck(l)) && seen.add(truck(l)));
  return { now: [...going, ...first], next: open.filter((l) => !going.includes(l) && !first.includes(l)) };
}

// How each broker pays, from their bills.
export function brokerStats(loads, invoices, revenue) {
  const by = {};
  loads.forEach((l) => {
    const name = l.broker || "No broker", b = (by[name.toLowerCase()] ??= { name, loads: 0, rate: 0, miles: 0, owed: 0, short: 0, days: [] }), bill = billOf(l, invoices, revenue);
    b.loads++; b.rate += cents(l.rate); b.miles += n(l.miles); b.owed += bill?.owed || 0; b.short += bill?.short || 0;
    const last = bill?.paid && (bill.payments.map((r) => r.date).sort().pop() || bill.inv.paidDate);
    if (last && bill.inv.issueDate) b.days.push(Math.max(0, daysSince(bill.inv.issueDate) - daysSince(last)));
  });
  return Object.values(by).map((b) => ({ ...b, perMile: b.miles ? b.rate / b.miles / 100 : null, days: b.days.length ? Math.round(b.days.reduce((s, x) => s + x, 0) / b.days.length) : null })).sort((a, b) => b.loads - a.loads);
}

// Fuel tax (IFTA) is due four times a year. Returns the next due day if it is close and not marked filed.
export function iftaDue(filings, statusOf, now = new Date()) {
  const days = [["ifta-q1", 0, 31], ["ifta-q2", 3, 30], ["ifta-q3", 6, 31], ["ifta-q4", 9, 31]];
  const list = [0, 1].flatMap((y) => days.map(([id, m, d]) => ({ id, date: stamp(new Date(now.getFullYear() + y, m, d)).slice(0, 10) })));
  const next = list.find((x) => daysUntil(x.date, now) >= 0), f = filings.find((x) => x.id === next.id);
  return f && daysUntil(next.date, now) <= 45 && statusOf(f, now) !== "Filed" ? next.date : null;
}
