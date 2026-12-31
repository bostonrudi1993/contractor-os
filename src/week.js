// ─── week.js ─────────────────────────────────────────────────────────────────
// The sums behind the dashboard on Today and the chart on Money. No screens here, so they are easy to check.
// In SQL terms these are GROUP BY queries: money by day, by six days, or by month. Everything is in whole cents.
// ─────────────────────────────────────────────────────────────────────────────
import { parseDay } from "./dates.js";
import { addDays, cents, personWeek } from "./paySheet.js";

const total = (rows) => rows.reduce((s, r) => s + cents(r.amount), 0);
const between = (rows, start, end) => rows.filter((r) => r.date >= start && r.date <= end);
const say = (day, o) => parseDay(day).toLocaleDateString("en-US", o);

// Money in for each day of the week that begins on start. A payment dated after today has not come in yet.
export const moneyByDay = (revenue, start, today) => Array.from({ length: 7 }, (_, i) => {
  const date = addDays(start, i);
  return { date, label: say(date, { weekday: "short" }), in: date > today ? 0 : total(revenue.filter((r) => r.date === date)) };
});

// What the crew is still owed: this pay week so far, and anything left unpaid from the week before.
export function crewOwed(sheet, payroll, start) {
  const ids = [...new Set(sheet.filter((r) => r.type !== "debt").map((r) => String(r.driverId)))];
  const owed = (from) => ids.reduce((s, id) => s + personWeek(sheet, payroll, id, from).due.send, 0);
  return { now: owed(start), before: owed(addDays(start, -7)) };
}

// Money in and out for the last 7, 30 or 365 days, split into the bars of the chart: days, 6 days at a time, or months.
// Pass only rows inside those days, so the bars always add up to the totals on the page.
export function moneyBars(ins, outs, range, today) {
  const first = addDays(today, 1 - range), bars = [];
  for (let start = first; start <= today; ) {
    const d = parseDay(start), last = `${start.slice(0, 8)}${String(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()).padStart(2, "0")}`;
    const to = range === 7 ? start : range === 30 ? addDays(start, 5) : last, end = to > today ? today : to;
    const label = range === 7 ? say(start, { weekday: "short" }) : range === 30 ? say(start, { month: "short", day: "numeric" }) : say(start, { month: "narrow" });
    const name = range === 7 ? say(start, { weekday: "long" }) : range === 30 ? `${say(start, { month: "short", day: "numeric" })} to ${say(end, { month: "short", day: "numeric" })}` : say(start, { month: "long", year: "numeric" });
    bars.push({ start, label, name, in: total(between(ins, start, end)), out: total(between(outs, start, end)) });
    start = addDays(end, 1);
  }
  return bars;
}
