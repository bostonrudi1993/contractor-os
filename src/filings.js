// ─── filings.js ──────────────────────────────────────────────────────────────
// Is a recurring filing done for the current period? "Filed" lasts until 90 days before the
// next deadline (less for short periods), then it goes back to pending.
// ─────────────────────────────────────────────────────────────────────────────
const DAY = 86400000;
const PERIOD_DAYS = { Annual: 365, Biennial: 730, Quarterly: 91, Monthly: 30 };
const MONTHS = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];

const localDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };

// "Oct 31" → that day in the given year. "2026-10-31" → that exact date. Otherwise null.
function deadline(text, year) {
  const t = (text || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return localDate(t);
  const m = t.toLowerCase().match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?$/);
  if (!m || !MONTHS.includes(m[1])) return null;
  return new Date(m[3] ? Number(m[3]) : year, MONTHS.indexOf(m[1]), Number(m[2]));
}

export function filingStatus(filing, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const period = PERIOD_DAYS[filing.frequency];
  const exact = deadline(filing.dueDate, today.getFullYear());
  const fixedDate = /\d{4}/.test(filing.dueDate || "");

  if (!filing.filedDate) {
    return exact && fixedDate && exact < today ? "Overdue" : "Pending";
  }
  if (!period) return "Filed"; // ongoing and one-time

  const filed = localDate(filing.filedDate.slice(0, 10));
  let next = new Date(filed.getTime() + period * DAY);
  if (exact) {
    // Which deadline was it filed for? The nearest one. The next is one period later.
    const near = [-1, 0, 1].map((n) => {
      if (fixedDate || period < 365) return new Date(exact.getTime() + n * period * DAY);
      return deadline(filing.dueDate, filed.getFullYear() + n);
    }).sort((a, b) => Math.abs(a - filed) - Math.abs(b - filed))[0];
    next = new Date(near.getTime() + period * DAY);
  }
  if (today > next) return "Overdue";
  return next - today <= Math.min(90, period / 4) * DAY ? "Pending" : "Filed";
}
