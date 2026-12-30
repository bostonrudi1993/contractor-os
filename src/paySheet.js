// ─── paySheet.js ─────────────────────────────────────────────────────────────
// The math behind Payroll → Pay sheet. No screens here, so the rules are easy to read and check.
//
// Think of cos_pay_sheet as one SQL table. Each row is either:
//   a day worked   { id, type:"day", driverId, name, date, rate, note, runId }
//   an adjustment  { id, type:"damages" | "advance" | "bonus", driverId, name, date, amount, note, runId, debtId }
//   a debt         { id, type:"debt", kind:"damages" | "advance", driverId, name, date, amount, note }
//
// - Each day keeps its own rate, so changing someone's usual rate never changes old weeks.
// - Rows are stored by date, not by week, so the pay week can start on another day later.
// - A debt is the full amount someone owes. Each week's damages/advance row takes part of it off
//   (debtId says which debt). What is left = debt.amount − SUM(amount) of its rows, so the balance
//   carries over by itself and is never stored separately.
// - runId points at the pay run that paid the row. Delete that pay run and the row is unpaid again.
// ─────────────────────────────────────────────────────────────────────────────
import { isoDate, parseDay } from "./dates.js";

export const KINDS = {
  damages: { label: "Damages", sign: -1 },
  advance: { label: "Advance", sign: -1 },
  bonus: { label: "Bonus", sign: 1 },
};
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DEFAULT_WEEK_START = 6; // Saturday. Companies can change it (settings.payWeekStart).

// Money is added up in whole cents, because 0.1 + 0.2 is not exactly 0.3 in JavaScript.
export const cents = (x) => Math.round((parseFloat(x) || 0) * 100);
export const money = (c) =>
  `${c < 0 ? "−" : ""}$${Math.abs(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export const addDays = (day, n) => {
  const d = parseDay(day);
  return isoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
export const weekStartOf = (day, startsOn = DEFAULT_WEEK_START) => addDays(day, -((parseDay(day).getDay() - startsOn + 7) % 7));
export const dayId = (driverId, date) => `day-${driverId}-${date}`;

export const rowsFor = (sheet, driverId, start) => {
  const end = addDays(start, 6);
  return sheet.filter((r) => r.type !== "debt" && String(r.driverId) === String(driverId) && r.date >= start && r.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
};

export function totals(rows) {
  const days = rows.filter((r) => r.type === "day");
  const extras = rows.filter((r) => r.type !== "day");
  const earned = days.reduce((sum, r) => sum + cents(r.rate), 0);
  const net = extras.reduce((sum, r) => sum + KINDS[r.type].sign * cents(r.amount), earned);
  return { days, extras, earned, net, send: Math.max(0, net) }; // never send less than nothing
}

// "4 × $180 + 1 × $220 − $60 damages"
export function describe(rows) {
  const { days, extras } = totals(rows);
  const byRate = new Map();
  days.forEach((r) => byRate.set(cents(r.rate), (byRate.get(cents(r.rate)) || 0) + 1));
  const text = [...byRate].map(([rate, n]) => `${n} × ${money(rate)}`).join(" + ")
    + extras.map((r) => ` ${KINDS[r.type].sign < 0 ? "−" : "+"} ${money(cents(r.amount))} ${KINDS[r.type].label.toLowerCase()}`).join("");
  return text.trim();
}

// What is still owed on a debt, in cents. Pass a date to see it as of that day.
export const leftOn = (sheet, debt, until = "9999") =>
  cents(debt.amount) - sheet.filter((r) => r.debtId === debt.id && r.date <= until).reduce((sum, r) => sum + cents(r.amount), 0);

// Debts this person has not finished paying by that day.
export const debtsOf = (sheet, driverId, until) =>
  sheet.filter((r) => r.type === "debt" && String(r.driverId) === String(driverId) && r.date <= until)
    .map((debt) => ({ debt, left: leftOn(sheet, debt, until) }));

// When deductions are more than the pay, lower them until they fit. The rest stays owed.
// Returns { rowId: new amount }.
export function fitDeductions(open) {
  let over = -totals(open).net;
  const out = {};
  open.filter((r) => r.debtId).reverse().forEach((r) => {
    const cut = Math.min(Math.max(over, 0), cents(r.amount));
    if (cut > 0) { out[r.id] = (cents(r.amount) - cut) / 100; over -= cut; }
  });
  return out;
}

// One person's week, split into what is already paid and what is still owed.
export function personWeek(sheet, payroll, driverId, start) {
  const rows = rowsFor(sheet, driverId, start);
  const runOf = (r) => (r.runId ? payroll.find((p) => p.id === r.runId) : undefined);
  const open = rows.filter((r) => !runOf(r));
  const runs = [...new Set(rows.map(runOf).filter(Boolean))];
  return {
    rows, open, runs,
    isPaidRow: (r) => !!runOf(r),
    settled: runs.length > 0 && open.length === 0,
    due: totals(open),
    paid: runs.reduce((sum, run) => sum + cents(run.gross), 0),
  };
}

// Turns the open rows into the same kind of pay run the Pay Runs tab uses, plus its expense.
// The id comes from the driver and first unpaid day, so two people tapping "Mark paid" at the
// same moment make one pay run, not two.
export function makePayRun({ driverId, name, payRate, open, start, today, payroll }) {
  const t = totals(open);
  const base = `sheet-${driverId}-${open[0].date}`;
  let id = base;
  for (let n = 2; payroll.some((p) => p.id === id); n++) id = `${base}-${n}`;
  const short = (r) => parseDay(r.date).toLocaleDateString("en-US", { weekday: "short" });
  const notes = [
    ...t.days.filter((r) => r.note).map((r) => `${short(r)}: ${r.note}`),
    ...t.extras.filter((r) => r.note).map((r) => `${KINDS[r.type].label}: ${r.note}`),
  ].join("; ");
  const end = addDays(start, 6);
  const run = {
    id, driverId, driverName: name, periodStart: start, periodEnd: end,
    gross: t.send / 100, breakdown: describe(open), notes, date: today,
    payType: "per_day", payRate, status: "paid", paidDate: today,
    advances: t.extras.filter((r) => r.type === "advance").reduce((sum, r) => sum + cents(r.amount), 0) / 100,
  };
  const expense = t.send > 0 && {
    id: `${id}-expense`, date: today, category: "driver_pay", amount: run.gross,
    description: `Pay — ${name} (${start} → ${end})`, vehicle: "", source: "payroll", sourceId: id,
  };
  return { run, expense };
}
