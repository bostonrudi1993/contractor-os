import { money as fromCents } from "../../paySheet.js";
import { Icon } from "./ui.jsx";

// The pieces of the bold look: the color block on top of each page, the bar chart, the drawn trucks and the number tiles.
// They only draw what they are given. The sums are in src/week.js, and the look is in simple.css.

// title can be left out when children bring their own heading, such as the day with its arrows.
export const Hero = ({ back, title, side, big, small, sub, tour, children }) => (
  <header className="sx-hero" data-tour={tour}>
    {back}
    {title && <div className="row"><h1>{title}</h1>{side}</div>}
    {children}
    {big != null && <div className={`num big ${small || String(big).length > 8 ? "long" : ""}`}>{big}</div>}
    {sub && <p>{sub}</p>}
  </header>
);

// bars = [{ label, name, in, out }]. out is left out when only money in is shown.
export const Bars = ({ bars, on, onPick }) => {
  const top = Math.max(1, ...bars.flatMap((b) => [b.in, b.out || 0]));
  const bar = (n, kind) => <i className={kind} style={{ height: `${n > 0 ? Math.max(4, (n / top) * 100) : 2}%` }} />;
  return (
    <div className="sx-bars">{bars.map((b, i) => (
      <button key={b.name} aria-pressed={i === on} aria-label={`${b.name}, ${fromCents(b.in)} came in${b.out != null ? `, ${fromCents(b.out)} went out` : ""}`} onClick={() => onPick(i)}>
        <span>{bar(b.in, "in")}{b.out != null && bar(b.out, "out")}</span>{b.label}
      </button>
    ))}</div>
  );
};

// state: 0 not out yet, 1 on the road, 2 done
const BODY = {
  box: <><path className="t1" d="M4 4h74v42H4z" /><path className="t2" d="M4 38h74v8H4z" /><path className="t3" d="M4 20h74v7H4zM81 16h14q4 0 6 4l6 12 6 3q3 1 3 5v8H81z" /><path className="t4" d="M81 40h35v8H81z" /><path className="t5" d="M89 20h6q2 0 3 3l4 9H89z" /></>,
  van: <><path className="t1" d="M6 48V16q0-6 6-6h62q8 0 13 8l9 14 9 4q3 2 3 6v6z" /><path className="t2" d="M6 40h102v8H6z" /><path className="t3" d="M6 28h72v6H6z" /><path className="t5" d="M70 16h6q5 0 8 5l6 11H70z" /></>,
  semi: <><path className="t1" d="M2 6h76v38H2z" /><path className="t2" d="M2 36h76v8H2z" /><path className="t3" d="M2 20h76v6H2zM82 14h14q4 0 6 4l4 12 9 3q3 1 3 5v10H82z" /><path className="t4" d="M82 40h36v8H82z" /><path className="t5" d="M92 18h5q2 0 3 3l3 9H92z" /></>,
};
export const Truck = ({ kind = "box", state = 1 }) => (
  <svg className={`sx-truck ${state ? "" : "off"}`} viewBox="0 0 122 60" aria-hidden="true">
    {BODY[kind]}
    {(kind === "semi" ? [14, 32, 90, 108] : [24, 94]).map((x) => <g key={x}><circle className="t6" cx={x} cy="50" r="8" /><circle className="t7" cx={x} cy="50" r="3.500" /></g>)}
    {state === 2 && <><circle className="t8" cx="109" cy="12" r="11" /><path className="t9" d="M104 12l4 4 7-8" /></>}
  </svg>
);

// A load on its way: the truck moves along the line as each step is tapped.
export const Road = ({ at, state }) => (
  <span className="sx-road" aria-hidden="true"><i style={{ width: `${at * 100}%` }} /><span style={{ left: `calc((100% - 104px) * ${at})` }}><Truck kind="semi" state={state} /></span></span>
);

const jump = (id) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

// items = [{ id, name, note, state }]. state -1 means it needs a driver.
// Up to 9 are drawn as trucks. A long list, as Amazon owners can have, becomes one bar.
export const Fleet = ({ title, kind, items, words }) => {
  if (items.length < 2) return null;
  const count = (s) => items.filter((x) => x.state === s).length;
  const parts = [[2, words[2]], [1, words[1]], [0, words[0]], [-1, count(-1) === 1 ? "needs a driver" : "need a driver"]].map(([s, word]) => [s, word.toLowerCase(), count(s)]).filter(([, , n]) => n);
  return (
    <section className="stack">
      <div className="row"><h2>{title}</h2><p className="dim">{parts.filter(([s]) => s > 0).map(([, word, n]) => `${n} ${word}`).join(", ") || `None ${words[1].toLowerCase()} yet`}</p></div>
      {items.length <= 9
        ? <div className={`sx-fleet ${items.length === 4 || items.length === 2 ? "even" : ""}`}>{items.map((x) => <button key={x.id} onClick={() => jump(`run-${x.id}`)}><Truck kind={kind} state={Math.max(0, x.state)} /><strong>{x.name}</strong><span className={x.state < 0 ? "bad" : "dim"}>{x.note}</span></button>)}</div>
        : <div className="card"><div className="sx-split" aria-hidden="true">{parts.map(([s, , n]) => <i key={s} className={`p${s}`} style={{ flexGrow: n }} />)}</div><div className="wrap">{parts.map(([s, word, n]) => <span className="sx-key" key={s}><i className={`p${s}`} />{n} {word}</span>)}</div></div>}
    </section>
  );
};

// tiles = [{ label, value, note, part, onClick }]. Empty ones are skipped. part (0 to 1) draws a bar under the number.
export const Tiles = ({ tiles }) => {
  const list = tiles.filter(Boolean);
  return list.length > 0 && <div className="sx-tiles">{list.map((t) => {
    const inside = <><span className="dim">{t.label}</span><span className={`num ${String(t.value).length > 8 ? "long" : ""}`}>{t.value}</span>{t.part != null && <span className="meter"><i style={{ width: `${t.part * 100}%` }} /></span>}{t.note && <span className="dim">{t.note}</span>}</>;
    return t.onClick ? <button className="card" key={t.key || t.label} onClick={t.onClick}>{inside}</button> : <div className="card" key={t.key || t.label}>{inside}</div>;
  })}</div>;
};
export const attentionTile = (n) => ({ label: "Needs attention", value: n, note: n ? "" : "Nothing right now", onClick: n ? () => jump("sx-attention") : undefined });

export const Warn = ({ tone, children }) => <span className={`sx-chip ${tone}`}><Icon name={tone === "ok" ? "check" : "damage"} />{children}</span>;
export const Face = ({ name, on }) => <span className={`sx-face ${on ? "on" : ""}`} aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>;
