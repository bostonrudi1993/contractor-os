// Lists the English words on the screens that have no Spanish yet.  Run it with:  npm run spanish
// It reads the code in src/, collects the text people can see, and looks each one up the way the app does.
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { makeTranslate } from "../src/spanish/translate.js";
const traverse = createRequire(import.meta.url)("@babel/traverse").default;

const root = new URL("../src/", import.meta.url).pathname;
// Text in these places is never on a screen, or is code: looks, ids, web addresses, saved words.
const SKIP_ATTR = /^(className|style|id|name|type|key|href|src|d|viewBox|role|rel|target|fill|stroke.*|transform|autoComplete|inputMode|accept|htmlFor|data-.*|aria-(hidden|live|labelledby|describedby|pressed|current)|points|preserveAspectRatio|textAnchor|fontFamily|gradientUnits|offset|stopColor|filter|value|accent|color|kind|tone|method|colorScheme|routing)$/;
const SKIP_KEY = /^(fontFamily|border.*|background.*|gridTemplate.*|padding|margin|transform|transition|animation|color|boxShadow|flex|font|filter|display|position|whiteSpace|textTransform|letterSpacing|cursor|outline|inset|width|height|content|Authorization|method|className|gridColumn|gridRow|overflow.*|minHeight|maxHeight|textAlign|alignItems|justifyContent)$/;
const looksLikeText = (s) => /[A-Za-z]{2}/.test(s.replace(/\{\d+\}/g, "")) && !/^(https?:|\/|\.|#|cos_|--|@|data:|var\(|[a-z]+(\/|:|_)[a-z]|M\d)/.test(s) && !/^[a-z0-9_.\-/]*$/.test(s.trim()) && !/^[a-z]+([A-Z][a-z]*)+$/.test(s) && !/\d(px|vh|vw|fr|em|rem)\b|rgba?\(|gradient\(|sans-serif|monospace|https?:\/\//.test(s);

// Every way an expression can read. {0} stands for something that is only known when the app runs.
function ways(n) {
  if (!n) return [null];
  if (n.type === "StringLiteral" || n.type === "JSXText") return [n.type === "JSXText" ? jsxText(n.value) : n.value];
  if (n.type === "TemplateLiteral") return join(n.quasis.flatMap((q, i) => [[q.value.cooked], ...(n.expressions[i] ? [ways(n.expressions[i])] : [])]));
  if (n.type === "ConditionalExpression") return [...ways(n.consequent), ...ways(n.alternate)];
  if (n.type === "LogicalExpression" && n.operator === "&&") { const w = ways(n.right); return w.some((x) => x !== null) ? ["", ...w] : [null]; }
  if (n.type === "LogicalExpression") return [null, ...ways(n.right)];
  if (n.type === "BinaryExpression" && n.operator === "+") return join([ways(n.left), ways(n.right)]);
  if (n.type === "NullLiteral" || (n.type === "Identifier" && n.name === "undefined")) return [""];
  if (n.type === "JSXExpressionContainer") return ways(n.expression);
  return [null];
}
const join = (parts) => parts.reduce((all, p) => { const u = [...new Set(p)]; return all.length * u.length > 48 ? all.map((a) => [...a, null]) : all.flatMap((a) => u.map((x) => [...a, x])); }, [[]]).map((a) => a.reduce((s, x) => s + (x === null ? "\u0000" : x), ""));
const jsxText = (s) => { // the same spaces React keeps
  const lines = s.split(/\r?\n/);
  return lines.map((l, i) => { let x = l.replace(/\t/g, " "); if (i) x = x.replace(/^ +/, ""); if (i < lines.length - 1) x = x.replace(/ +$/, ""); return x; }).filter(Boolean).join(" ");
};
const number = (s) => { let i = 0; return s.replace(/\u0000+/g, () => `{${i++}}`).trim(); };

export function collect() {
  const found = new Map();
  const add = (s, where) => { if (s == null) return; const x = number(s); if (looksLikeText(x) && !found.has(x)) found.set(x, where); };
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(`${dir}${f.name}/`) : /\.jsx?$/.test(f.name) ? [`${dir}${f.name}`] : []));
  for (const file of walk(root)) {
    const short = file.slice(root.length);
    if (/^(spanish\/|freePaySheet|supabase|merge|importSheet|config\/styles)/.test(short)) continue;
    const ast = parse(readFileSync(file, "utf8"), { sourceType: "module", plugins: ["jsx"] });
    const at = (n) => `${short}:${n.loc.start.line}`;
    const inside = new Set();
    const mark = (n) => { inside.add(n); for (const k of ["quasis", "expressions", "consequent", "alternate", "left", "right", "expression"]) { const v = n[k]; if (!v || k === "test") continue; (Array.isArray(v) ? v : [v]).forEach((x) => x && ["StringLiteral", "TemplateLiteral", "ConditionalExpression", "LogicalExpression", "BinaryExpression"].includes(x.type) && mark(x)); } };
    const skipped = (p) => p.findParent((q) => (q.isJSXAttribute() && SKIP_ATTR.test(q.node.name.name || "")) || (q.isObjectProperty() && SKIP_KEY.test(q.node.key.name || q.node.key.value || "")) || q.isImportDeclaration() || (q.isCallExpression() && /^(callAI|fetch|authedFetch|console|track)$/.test(q.node.callee.name || q.node.callee.object?.name || "")));
    traverse(ast, {
      "JSXElement|JSXFragment"(p) {
        if (["style", "script"].includes(p.node.openingElement?.name.name)) return p.skip();
        let run = [];
        const flush = () => { if (run.length) { join(run.map(ways)).forEach((s) => add(s, at(run[0]))); } run = []; };
        const isNode = (e) => e && (/^JSX(Element|Fragment)$/.test(e.type) || (e.type === "LogicalExpression" && isNode(e.right)) || (e.type === "ConditionalExpression" && (isNode(e.consequent) || isNode(e.alternate))) || (e.type === "CallExpression" && e.callee.property?.name === "map"));
        for (const c of p.node.children) {
          if (c.type === "JSXText" ? jsxText(c.value) : c.type === "JSXExpressionContainer" && !isNode(c.expression) && c.expression.type !== "JSXEmptyExpression") { run.push(c); if (c.expression) mark(c.expression); } else if (c.type !== "JSXText" && c.expression?.type !== "JSXEmptyExpression") flush();
        }
        flush();
      },
      "StringLiteral|TemplateLiteral|BinaryExpression|ConditionalExpression"(p) {
        if (inside.has(p.node) || skipped(p)) return;
        const up = p.parent;
        if (up.type === "BinaryExpression" && up.operator !== "+") return;
        if ((up.type === "ObjectProperty" && up.key === p.node) || up.type === "MemberExpression" || up.type === "SwitchCase" || up.type === "ConditionalExpression" && up.test === p.node) return;
        if (up.type === "CallExpression" && /^(includes|startsWith|endsWith|test|replace|split|join|getItem|setItem|removeItem|querySelector|getElementById|createElement|closest|addEventListener|removeEventListener|set|upd|indexOf|matchMedia)$/.test(up.callee.property?.name || up.callee.name || "")) return;
        if (p.isBinaryExpression() && p.node.operator !== "+") return;
        if (p.isConditionalExpression()) { return; }
        mark(p.node);
        ways(p.node).forEach((s) => add(s, at(p.node)));
      },
    });
  }
  return found;
}

// These pages stay in English on purpose: a bank reads the loan report, and Observability is only for us.
const ENGLISH = /LenderReport|Observability/;
// Not for people to read: ids, reports made for printing, AI instructions and text saved or sent in English.
const CODE = /^[a-z]+-\{\d\}|_\{\d\}|<\/?(tr|td|html|!DOCTYPE)|^select:|\[\^|\[\\s|JSON|^en-US$|VITE_|^\{\d\}-|You are a DOT|^(From|To|Rate|Waiting|Load number|Picked up|Other charges|Extra stops|Paid so far|Invoice)\b.*\{\d\}|^ContractorOS[-_]/;

// Looked at and left as they are: brand names, codes, examples, and layouts with only numbers in them.
const SAME = new Set([
  "Route A",
  "finished {0}",
  "Solo",
  "Enterprise",
  "CONTRACTOR",
  "OS",
  "bostonrudi1993@gmail.com",
  "ContractorOS LLC Alerts Enabled",
  "Compliance alerts enabled. SMS: {0}",
  "Compliance alerts enabled.",
  "🔴 Compliance Alert",
  "DOT Inspection expiring in 14 days — Unit 1",
  "My Fleet",
  "MC-{0}",
  "ContractorOS LLC",
  "🩺 Observability",
  "Chicago, IL to Nashville, TN\n487 miles | 42,000 lbs\nRate: $1,450\nPickup: Tomorrow 7am\nBroker: Coyote Logistics",
  "{0} · {1} · ${2} · {3}mi",
  "{0} · — · ${1} · {2}mi",
  "DAT One",
  "Truckstop.com",
  "123Loadboard",
  "Amazon Relay",
  "Uber Freight",
  "GoShip",
  "FedEx Ground",
  "Amazon DSP",
  "Lowe's / Home Depot",
  "USPS",
  "Lowe's",
  "dispatch@broker.com",
  "3ALACWDT...",
  "International 4300",
  "IFTA",
  "contact@company.com",
  "FedEx Ground, Amazon, etc.",
  "{0} {1} · ContractorOS",
  "{0}KB",
  "{0}MB",
  "ContractorOS",
  "{0}mi · {1}",
  "Truck {0}",
  "{0} \"{1}\" · VIN:{2} · {3} {4}",
  "{0} \"{1}\" · VIN:{2} · {3}",
  "{0} \"{1}\" · VIN:{2} {3}",
  "{0} \"{1}\" · VIN:{2}",
  "{0} · VIN:{1} · {2} {3}",
  "{0} · VIN:{1} · {2}",
  "{0} · VIN:{1} {2}",
  "{0} · VIN:{1}",
  "{0} · {1} mi · {2}",
  "{0} · {1} mi",
  "{0} mi",
  "{0} gal",
  "SC",
  "EFS / Comcheck",
  "Comdata",
  "Relay",
  "{0} — {1} gal · {2}",
  "{0} — {1} gal",
  "{0} · {1} · {2} mi · {3}",
  "{0} · {1} · {2} mi",
  "${0}/gal",
  "Michelin XDN2, Bridgestone...",
  "not authorized",
  "MCS-150",
  "UCR",
  "IRP",
  "Drug Clearinghouse",
  "BOC-3",
  "DBA: {0}",
  "USDOT# {0} · {1}",
  "USDOT# {0}",
  "INV-{0}",
  "Hub Group, FedEx Ground...",
  "{0} mi × ${1}/mi",
  "ContractorOS · {0}",
  "{0}→{1} · {2}mi",
  "My Fleet LLC",
  "Greer, SC",
  "you@company.com",
  "English",
  "Español",
  "CO",
  "{0}:{1} AM",
  "{0}:{1} PM",
  "Greenville, SC",
  "Atlanta, GA",
  "{0} and {1}",
  "FedEx",
  "Amazon",
  "This {0}",
  "Last {0}",
  "CX12 9:40 AM 182 301\nCX15 9:40 AM 176 288",
]);

const run = process.argv[1] === fileURLToPath(import.meta.url);
if (run) {
  const { default: words } = await import("../src/spanish/words.js");
  const translate = makeTranslate(words);
  // A real sentence has something in place of {0}, so try it with a number and with a name.
  const known = (s) => /^[^A-Za-z]*$/.test(s) || words[s] !== undefined || ["7", "Zed Q"].some((x) => { const t = s.replace(/\{\d\}/g, x); return translate(t) !== t; });
  const gaps = [...collect()].filter(([s, w]) => !ENGLISH.test(w) && !CODE.test(s) && !SAME.has(s) && !known(s));
  gaps.forEach(([s, w]) => console.log(`${w}\t${JSON.stringify(s)}`));
  const broken = Object.entries(words).filter(([en, es]) => (en.match(/\{\d\}/g) || []).sort().join() !== (es.match(/\{\d\}/g) || []).sort().join());
  broken.forEach(([en]) => console.log(`words.js\tThe {0} parts don't match: ${JSON.stringify(en)}`));
  console.log(gaps.length || broken.length ? `\n${gaps.length} without Spanish. Add them to src/spanish/words.js.` : "Everything has Spanish.");
}
