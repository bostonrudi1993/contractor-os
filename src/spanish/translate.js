// Finds the Spanish for a sentence. makeTranslate(words) returns a function: English in, Spanish out.
// Tried in this order: the whole sentence, a sentence with changing parts, a date, then the parts of a list.
const MONTHS = { jan: "ene", feb: "feb", mar: "mar", apr: "abr", may: "may", jun: "jun", jul: "jul", aug: "ago", sep: "sep", oct: "oct", nov: "nov", dec: "dic" };
const LONG = { january: "enero", february: "febrero", march: "marzo", april: "abril", may: "mayo", june: "junio", july: "julio", august: "agosto", september: "septiembre", october: "octubre", november: "noviembre", december: "diciembre" };
const month = (m) => LONG[m.toLowerCase()] || MONTHS[m.slice(0, 3).toLowerCase()];
const NAMES = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const DAY = new RegExp(`^(?:((?:Sun|Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?)(?:day)?),? )?${NAMES} (\\d{1,2})(?:, (\\d{4}))?$`);
const MONTH = new RegExp(`^${NAMES}(?: (\\d{4}))?$`);
const WEEKDAY = /^(domingo|lunes|martes|miércoles|jueves|viernes|sábado|hoy|ayer|mañana)$/i;

const letters = (s) => s.replace(/\{\d\}/g, "").replace(/[^A-Za-z]/g, "").length;
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1), upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function makeTranslate(words) {
  const exact = new Map(Object.entries(words));
  // "Pay for {0}" becomes a search pattern. The ones with the most words go first, so the closest match wins.
  const patterns = Object.keys(words).filter((k) => /\{\d\}/.test(k)).sort((a, b) => letters(b) - letters(a) || b.length - a.length).map((k) => ({
    find: new RegExp(`^${k.split(/\{\d\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([^\\n]+?)")}$`),
    es: words[k], short: letters(k) <= 3,
  }));

  function date(s) {
    let m = s.match(DAY);
    if (m) return `${m[1] ? `${lower(exact.get(m[1]) || m[1])}, ` : ""}${m[3]} ${m[4] && !MONTHS[m[2].toLowerCase()] ? "de " : ""}${month(m[2])}${m[4] ? ` ${m[4]}` : ""}`;
    m = s.match(MONTH);
    return m ? `${month(m[1])}${m[2] ? ` ${m[2]}` : ""}` : null;
  }

  // Spanish, or null when there is none.
  function find(s, depth = 0) {
    if (exact.has(s)) return exact.get(s);
    const day = date(s);
    if (day) return day;
    if (depth > 4 || letters(s) < 2) return null;
    for (const { find: re, es, short } of patterns) {
      const m = s.match(re);
      if (!m) continue;
      // "License: 20 days left" is a label and then "20 days left", so leave it for list() below.
      if (m.slice(1).some((x) => x.includes(": "))) continue;
      const bits = m.slice(1).map((x) => { const t = find(x, depth + 1); return { x, t }; });
      // "At {0}" is so short that it could match a name or a note. Then the rest has to be a number or known words.
      if (short && bits.some(({ x, t }) => t === null && !/\d/.test(x))) continue;
      return es.replace(/\{(\d)\}/g, (_, i, at) => { const { x, t } = bits[i]; return t === null ? x : at > 0 && WEEKDAY.test(t) ? lower(t) : t; });
    }
    // "Greenville, SC to Atlanta, GA"
    if (/^[^,]+, [A-Z]{2} to [^,]+, [A-Z]{2}$/.test(s)) return s.replace(" to ", " a ");
    // The same words with a small or a capital first letter.
    const turned = /^[a-z]/.test(s) ? exact.get(upper(s)) : exact.get(lower(s));
    if (turned) return /^[a-z]/.test(s) ? lower(turned) : upper(turned);
    // Amazon pages say van where the others say truck.
    if (/\bvans?\b/i.test(s) && !/\btrucks?\b/i.test(s)) {
      const t = find(s.replace(/\bvan/g, "truck").replace(/\bVan/g, "Truck"), depth + 3);
      if (t) return t.replace(/\bcamión\b/g, "vehículo").replace(/\bCamión\b/g, "Vehículo").replace(/\bcamiones\b/g, "vehículos").replace(/\bCamiones\b/g, "Vehículos").replace(/\btruck/g, "van").replace(/\bTruck/g, "Van");
    }
    // "🚛 Drivers", "• Insurance" or "Permits (3)": the words without what is around them.
    const [, sign, rest, count] = s.match(/^([^\p{L}\d$({]*)(.*?)( \(\d+\))?$/su) || [];
    if (rest && (sign || count)) { const t = find(rest, depth + 1); if (t) return sign + t + (count || ""); }
    return list(s, depth);
  }

  // "Fuel, 40 gallons" or "3 stops · 40 mi": each part on its own.
  function list(s, depth) {
    for (const by of ["\n", " · ", " — ", ". ", ": ", ", ", " + "]) {
      const parts = s.split(by);
      if (parts.length < 2) continue;
      const found = parts.map((x) => (x.trim() ? find(x, depth + 1) : null));
      if (found.some((t) => t !== null)) return found.map((t, i) => (t === null ? parts[i] : i && by === ", " && WEEKDAY.test(t) ? lower(t) : t)).join(by);
      return null;
    }
    const pair = s.split(" and ").map((x) => find(x, depth + 1));
    return pair.length === 2 && pair.every((t) => t !== null) ? pair.join(/^h?i/i.test(pair[1]) ? " e " : " y ") : null;
  }

  // Pages draw the same words again and again, so remember the answers.
  const seen = new Map();
  return (text) => {
    if (typeof text !== "string" || !/[A-Za-z]/.test(text)) return text;
    if (seen.has(text)) return seen.get(text);
    const [, before, middle, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const es = find(middle);
    const out = es === null ? text : before + es + after;
    if (es === null && import.meta.env?.DEV) (globalThis.__noSpanish ??= new Set()).add(middle);
    if (seen.size > 5000) seen.clear();
    seen.set(text, out);
    return out;
  };
}
