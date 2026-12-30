// ─── money.js ────────────────────────────────────────────────────────────────
// Small money rules used by more than one screen.
// ─────────────────────────────────────────────────────────────────────────────

// Pay runs, fuel and maintenance create an expense automatically. These find that expense.
// New ones carry sourceId. Older ones were made within a moment of the entry, with the same amount.
export const isLinkedExpense = (expense, source, entry, amount) =>
  expense.source === source &&
  (expense.sourceId != null
    ? expense.sourceId === entry.id
    : Math.abs(Number(expense.id) - Number(entry.id)) < 100 && parseFloat(expense.amount) === parseFloat(amount));

export const thisYear = () => String(new Date().getFullYear());

const OBLIGATION = /insurance|truck payment|vehicle payment|\blease\b|\bloan\b/i;

// Debt coverage: income BEFORE truck payments, insurance and loans, divided by those payments.
// When they are also logged as expenses they were already subtracted, so add them back once.
export function debtCoverage({ monthlyNet, monthlyFixed, expenses, monthKeys }) {
  if (!(monthlyFixed > 0)) return 0;
  const logged = expenses
    .filter((e) => monthKeys.includes(e.date?.slice(0, 7)) && OBLIGATION.test(`${e.category || ""} ${e.description || ""}`))
    .reduce((sum, e) => sum + parseFloat(e.amount || 0), 0) / monthKeys.length;
  return (monthlyNet + Math.min(logged, monthlyFixed)) / monthlyFixed;
}

export const lastMonthKeys = (count, now = new Date()) =>
  Array.from({ length: count }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
