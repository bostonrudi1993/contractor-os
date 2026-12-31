// Translates one piece of a page, such as a <button>, just before React draws it.
const SKIP = new Set(["style", "script", "textarea", "pre"]); // pre holds text to copy and send, such as a bill to a broker
const WORDS = ["placeholder", "title", "aria-label", "alt", "label"];
const isText = (x) => typeof x === "string" || typeof x === "number";
const isNothing = (x) => x == null || typeof x === "boolean";

// "Paid ", 20, " on ", "Dec 3" arrive as separate bits. They are joined first, so Spanish can put them in another order.
function words(list, translate) {
  const out = [];
  let run = [];
  const flush = () => {
    const bits = run.filter(isText);
    if (bits.length) {
      const now = bits.join(""), next = translate(now);
      // The same number of children in both languages, so React keeps what is around them.
      if (next === now) out.push(...run); else { out.push(next); for (let i = 1; i < run.length; i++) out.push(null); }
    } else out.push(...run);
    run = [];
  };
  for (const x of list) {
    if (isText(x) || isNothing(x)) run.push(x);
    else { flush(); out.push(Array.isArray(x) ? words(x, translate) : x); }
  }
  flush();
  return out;
}

export function show(type, props, translate) {
  if (!props || SKIP.has(type) || props.translate === "no") return props;
  const next = { ...props };
  for (const k of WORDS) if (typeof props[k] === "string") next[k] = translate(props[k]);
  const c = props.children;
  if (isText(c)) next.children = translate(String(c));
  else if (Array.isArray(c)) next.children = words(c, translate);
  // <option>Fuel</option> has no value, so the browser would save the words on it. Keep the English one.
  if (type === "option" && props.value === undefined) next.value = [c].flat(9).filter(isText).join("");
  return next;
}
