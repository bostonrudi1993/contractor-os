// ─── dates.js ────────────────────────────────────────────────────────────────
// Dates are stored as plain days, like "2026-12-30". JavaScript's toISOString() and
// new Date("2026-12-30") both use London time, which is already tomorrow in a US evening.
// Use these instead, so "today" is the day where the user is.
// ─────────────────────────────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, "0");

export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "2026-12-30" → midnight on that day, where the user is.
export const parseDay = (text) => {
  const m = String(text).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(+m[1], m[2] - 1, +m[3]) : new Date(text);
};

// Whole days from today: 0 = today, 1 = tomorrow, -1 = yesterday, null = no date.
// Rounded, because a day is 23 or 25 hours long when the clocks change.
export const daysUntil = (text, now = new Date()) =>
  text ? Math.round((parseDay(text) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000) : null;

export const daysSince = (text, now) => (text ? -daysUntil(text, now) : null);
