// ─── importSheet.js ──────────────────────────────────────────────────────────
// Reads a P&L file (.xlsx or .csv) into rows. Files laid out like our template (Date, Amount...)
// are read exactly, with no AI. Anything else is returned as text pieces for the AI to read.
// ─────────────────────────────────────────────────────────────────────────────
export const EXPENSE_CATEGORIES = ["fuel","maintenance","insurance","tires","repairs","driver_pay","tolls","permits","registration","ifta","ucr","eld","uniforms","equipment","phone","other"];

export const toCategory = (value) => {
  const c = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return EXPENSE_CATEGORIES.includes(c) ? c : "other";
};

export const toAmount = (value) => {
  if (typeof value === "number") return value;
  const t = String(value ?? "").trim();
  const n = parseFloat(t.replace(/[$,()\s]/g, ""));
  return Number.isFinite(n) ? (/^\(.*\)$/.test(t) ? -n : n) : null;
};

const pad = (n) => String(n).padStart(2, "0");
export const toDate = (value) => {
  if (value instanceof Date) return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
  const t = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  return m ? `${m[3].length === 2 ? "20" + m[3] : m[3]}-${pad(m[1])}-${pad(m[2])}` : "";
};

export function parseCsv(text) {
  const rows = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { rows[rows.length - 1].push(cell); cell = ""; }
    else if (c === "\n") { rows[rows.length - 1].push(cell); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}

// One sheet with "Date" and "Amount" headings → items. null if the headings aren't there.
function readTable(name, rows) {
  const headRow = rows.findIndex((r) => {
    const cells = r.map((c) => String(c ?? "").trim().toLowerCase());
    return cells.includes("date") && cells.some((c) => c.startsWith("amount"));
  });
  if (headRow < 0) return null;
  const heads = rows[headRow].map((c) => String(c ?? "").trim().toLowerCase());
  const col = (word) => heads.findIndex((h) => h.startsWith(word));
  const at = { date: col("date"), amount: col("amount"), description: col("description"), category: col("category"), vehicle: col("vehicle") };
  const text = (row, i) => (i < 0 ? "" : String(row[i] ?? "").trim());

  const revenue = [], expenses = [];
  rows.slice(headRow + 1).forEach((row) => {
    const date = toDate(row[at.date]), amount = toAmount(row[at.amount]);
    if (!date || amount === null) return;
    const item = { date, amount: Math.abs(amount), description: text(row, at.description), vehicle: text(row, at.vehicle) };
    const category = text(row, at.category);
    const isRevenue = /revenue|income/i.test(category) || (!category && (/revenue|income/i.test(name) || (!/expense/i.test(name) && amount > 0)));
    if (isRevenue) revenue.push({ ...item, category: "revenue" });
    else expenses.push({ ...item, category: toCategory(category) });
  });
  return { revenue, expenses };
}

export async function readSheets(file) {
  if (/\.xls$/i.test(file.name)) throw new Error("Older .xls files can't be read. In Excel, choose File → Save As and pick .xlsx or CSV.");
  if (/\.xlsx$/i.test(file.name)) {
    const { default: readExcel } = await import("read-excel-file/browser");
    return (await readExcel(file)).map((s) => ({ name: s.sheet, rows: s.data }));
  }
  return [{ name: file.name, rows: parseCsv(await file.text()) }];
}

const ROWS_PER_PIECE = 30;

export function readItems(sheets) {
  const tables = sheets.map((s) => readTable(s.name, s.rows)).filter(Boolean);
  if (tables.length) {
    return { revenue: tables.flatMap((t) => t.revenue), expenses: tables.flatMap((t) => t.expenses) };
  }
  const lines = sheets.flatMap((s) => s.rows)
    .map((r) => r.map((c) => (c instanceof Date ? toDate(c) : String(c ?? "").trim())).join(" | "))
    .filter((l) => l.replace(/[|\s]/g, ""));
  const pieces = [];
  for (let i = 0; i < lines.length; i += ROWS_PER_PIECE) pieces.push(lines.slice(i, i + ROWS_PER_PIECE).join("\n"));
  return { heading: lines.slice(0, 5).join("\n"), pieces };
}
