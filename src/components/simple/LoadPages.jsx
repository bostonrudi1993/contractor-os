import { useEffect, useState } from "react";
import { daysUntil } from "../../dates.js";
import { filingStatus } from "../../filings.js";
import { cents, money as fromCents } from "../../paySheet.js";
import { payMonth } from "../../tripDay.js";
import { STEPS, allMiles, billOf, brokerStats, costFromRecords, costOf, deliveredOn, iftaDue, loadsIn, nowAndNext, place, priceOf, rulesOf, setStep, shouldPay, stamp, stepOf, waitAt } from "../../loads.js";
import { Choice, Num, Sheet, Text, readNumber } from "./ui.jsx";
import { Hero, Road } from "./Dash.jsx";

// What only owner-operators have: loads from booked to paid, checking a load before taking it, and a page that
// checks what brokers paid. SimplePages.jsx does everything else and passes its shared pieces in as x.

const num = (n) => Math.round(n).toLocaleString("en-US");
const s_ = (n, one) => `${num(n)} ${n === 1 ? one : `${one}s`}`;
const perMile = (n) => `$${n.toFixed(2)}`;
const clock = (t) => { const [h, m] = t.slice(-5).split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const long = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ""}`);
const low = (s) => s.replace(/^(Today|Tomorrow|Yesterday|No date)$/, (m) => m.toLowerCase());
const number = (v) => { const n = readNumber(v); return n > 0 ? n : 0; };
const whole = (n) => n == null || (n >= 0 && n % 1 === 0);

// Counts the waiting time while the page is open.
function Waiting({ load, where }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  const w = waitAt(load, where); if (!w || w.left) return null;
  if (!(parseFloat(load.waitRate) > 0)) return <p>Here since {clock(w.came)}.</p>;
  return w.over > 0
    ? <p className="warn">{long(w.over)} past the free waiting time. {w.pay > 0 ? `The broker owes ${fromCents(w.pay)} for it so far.` : ""} Tell the broker now, and ask for the times in writing.</p>
    : <p>Here since {clock(w.came)}. Free waiting ends at {clock(w.ends)}, then ask for waiting pay.</p>;
}

// Three numbers in, one answer out. Nothing is saved until the load is booked.
function Calc({ rules, records, readLoad, onBook, onNumbers, back }) {
  const [v, set] = useState({ rate: "", miles: "", empty: "", stops: "" });
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [found, setFound] = useState({});
  const box = (k, label) => <label className="f">{label}<input inputMode="decimal" autoComplete="off" name={k} value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} /></label>;
  const bad = Object.values(v).some((x) => Number.isNaN(readNumber(x)));
  const pay = cents(number(v.rate)), miles = number(v.miles) + number(v.empty);
  const cost = costOf(rules, miles), price = priceOf(rules, miles, number(v.stops)), keep = pay - cost;
  const read = async () => {
    if (!text.trim() || busy) return;
    setBusy(true); setError("");
    try {
      const r = await readLoad(text);
      if (!r) throw new Error();
      const own = Object.fromEntries(Object.entries(r).filter(([, x]) => x != null && x !== "" && !/^unknown$/i.test(String(x))));
      setFound(own);
      const plain = (x) => { const n = readNumber(x); return n > 0 ? String(n) : ""; };
      set({ rate: plain(own.offeredRate), miles: plain(own.miles), empty: plain(own.deadheadMiles) || v.empty, stops: plain(own.extraStops) });
      if (!own.offeredRate || !own.miles) setError(`The message has no ${!own.offeredRate ? "price" : "miles"}. Type it in.`);
    } catch { setError("That could not be read. Type the numbers in instead."); }
    setBusy(false);
  };
  return (
    <>
      <Hero back={<div><button onClick={back}>‹ Loads</button></div>} title="Check a load" sub="See what it leaves you before you take it" />
      <div className="two">
        <section className="stack">
          <div className="card">{box("rate", "What they pay for the whole load")}{box("miles", "Miles with the load")}{box("empty", "Empty miles to get there")}{box("stops", "Extra stops, besides pickup and delivery")}</div>
          <details><summary>Paste the broker’s message instead</summary>
            <div className="card"><label className="f">Message or load post<textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></label><button onClick={read} disabled={busy}>{busy ? "Reading…" : "Fill in the boxes"}</button>{error && <p className="bad" role="alert">{error}</p>}<p className="dim">AI reads the message. Check the numbers against it.</p></div>
          </details>
        </section>
        <section className="stack">
          <div className="card" aria-live="polite">
            {bad ? <p className="bad">Use plain numbers, such as 1450.</p> : !pay || !number(v.miles) ? <p className="dim">Enter what they pay and the miles to see what you keep.</p> : <>
              <p className="dim">{keep < 0 ? "You lose about" : "You keep about"}</p><div className={`num huge ${keep < 0 ? "bad" : ""}`}>{fromCents(Math.abs(keep))}</div>
              <p className={keep < 0 ? "bad" : pay >= price ? "ok" : "warn"}>{keep < 0 ? `It costs more to run than it pays. Ask for at least ${fromCents(price)}.` : pay >= price ? (rules.keep > 0 ? "This meets your own price." : "This covers your cost to run it.") : `Below your own price. Ask for ${fromCents(price)}.`}</p>
              <div className="kv"><span>Pays for each loaded mile</span><span>{perMile(pay / 100 / number(v.miles))}</span><span>Pays for every mile, empty ones too</span><span>{perMile(pay / 100 / miles)}</span><span>Cost to run {s_(miles, "mile")}</span><span>{fromCents(cost)}</span><span>Your own price for it</span><span>{fromCents(price)}</span></div>
            </>}
            <button className="main" onClick={() => onBook({ ...found, ...v })}>Book this load</button>
          </div>
          <div className="card"><strong>Your cost is {perMile(parseFloat(rules.cost) || 0)} a mile</strong><p className="dim">{records ? `Your records for the last 90 days come to ${perMile(records)} a mile, if every cost is logged.` : "Fuel, repairs, truck payment, insurance and driver pay, divided by your miles."}</p><button onClick={onNumbers}>Change your numbers</button></div>
        </section>
      </div>
    </>
  );
}

function PaidForm({ bill, broker, today, onSave, onClose }) {
  const [typed, setTyped] = useState(String(bill.owed / 100)), n = readNumber(typed), short = n > 0 && cents(n) < bill.owed;
  return (
    <Sheet title={`${broker || "The broker"} paid`} onClose={onClose} onSave={(f) => {
      if (!(n > 0)) return "Enter the amount, such as 1450.";
      if (!f.get("date")) return "Pick the day.";
      if (short && !f.get("rest")) return "Say if they still owe the rest.";
      onSave(n, f.get("date"), !short || f.get("rest") === "done");
    }}>
      <p className="dim">The bill has {fromCents(bill.owed)} left on it.</p>
      <label className="f">Amount<input inputMode="decimal" name="amount" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
      {short && <Choice name="rest" label={`${fromCents(bill.owed - cents(n))} is missing`} options={[["owe", "They still owe it"], ["done", "They won’t pay it"]]} />}
      <Text name="date" label="Day" type="date" value={today} />
    </Sheet>
  );
}

export default function loadPages(x) {
  const { p, today, drivers, working, trucks, eq, near, fmt, go, locked, open, setOpen, close, say, change, newId, Top, Numbers, Setup, mustSetup, Attention, Locked, Photo, shrink } = x;
  const { dispatches, invoices, revenue, expenses, brokers, settings, setSettings, filings } = p;
  const rules = rulesOf(settings), loads = loadsIn(dispatches);
  const bill = (l) => billOf(l, invoices, revenue), step = (l) => stepOf(l, bill(l));
  const byId = (id) => loads.find((l) => l.id === id);
  const person = (id) => drivers.find((d) => eq(d.id, id));
  const nameOf = (l) => (l.driverId ? person(l.driverId)?.name || l.driverName : "");
  const editLoad = (id, own) => (list) => list.map((d) => (d.id === id ? { ...d, ...own } : d));
  const when = (day, time) => `${low(near(day))}${time ? ` at ${clock(time)}` : ""}`;
  const mine = (l) => !l.driverId || person(l.driverId)?.job === "Owner" || working.length < 2;
  const tel = (l) => (l.brokerPhone || "").replace(/[^\d+]/g, "");

  // ── The next thing to do on a load ──
  const Next = (l) => {
    const n = step(l), main = (text, onClick) => <button className="main" onClick={onClick}>{text}</button>, im = mine(l);
    if (n < 4) return main([im ? "I’m at the pickup" : "At the pickup", im ? "I’m loaded" : "Loaded", im ? "I’m at the delivery" : "At the delivery", im ? "I’m unloaded" : "Unloaded"][n], () =>
      change({ dispatches: (list) => list.map((d) => (d.id === l.id ? setStep(d, n + 1) : d)) }, [`At the pickup, ${clock(stamp())}`, `Loaded at ${clock(stamp())}`, `At the delivery, ${clock(stamp())}`, "Delivered. Add the signed paper, then make the bill."][n]));
    if (n === 4) return main("Add the signed paper", () => setOpen({ form: "loadpaper", id: l.id, kind: "signed" }));
    if (n === 5) return main("Make the bill", () => setOpen({ form: "bill", id: l.id }));
    if (n === 6) return main("They paid me", () => setOpen({ form: "paid", id: l.id }));
    return null;
  };
  const Card = (l) => {
    const n = step(l);
    return (
      <article className="card" key={l.id}>
        <button className="open" onClick={() => go("loads", l.id)}>
          <span className="row"><span className="dim">{STEPS[n]}{l.vehicleName && trucks.length > 1 ? `, ${l.vehicleName}` : ""}{nameOf(l) && !mine(l) ? `, ${nameOf(l)}` : ""}</span><span className="num r24">{fromCents(cents(l.rate))}</span></span>
          <h3>{place(l)}</h3>
          {n < 5 && <Road at={[0, 0.03, 0.5, 0.97, 1][n]} state={n === 0 ? 0 : n === 4 ? 2 : 1} />}
          <span>{n < 2 ? `Pick up ${when(l.date, l.pickupTime)}` : n < 4 ? `Deliver ${when(l.toDate, l.toTime)}` : `Delivered ${low(near(deliveredOn(l)))}`}</span>
          <span className="dim">{[`${num(allMiles(l))} miles${parseFloat(l.empty) > 0 ? `, ${num(l.empty)} of them empty` : ""}`, l.broker].filter(Boolean).join(", ")}</span>
        </button>
        {(n === 1 || n === 3) && <Waiting load={l} where={n === 1 ? "pickup" : "delivery"} />}
        {Next(l)}
        {n < 4 && <div className="acts">{tel(l) && <a className="btn" href={`tel:${tel(l)}`}>Call the broker</a>}<button onClick={() => go("loads", l.id)}>Open load</button></div>}
      </article>
    );
  };
  const right = (l) => {
    const n = step(l), b = bill(l);
    if (n === 6) return b.late ? [`${s_(b.late, "day")} late`, "bad"] : [b.inv.dueDate ? `Due ${fmt(b.inv.dueDate)}` : "No due date", "dim"];
    if (n === 7) return b.short ? [`Short ${fromCents(b.short)}`, "bad"] : ["Paid", "ok"];
    return [n === 4 ? "Needs the paper" : n === 5 ? "Bill it" : STEPS[n], n > 3 ? "warn" : "dim"];
  };
  const Rows = ({ list }) => <ul className="li">{list.map((l) => { const [text, tone] = right(l), b = bill(l); return <li key={l.id}><button onClick={() => go("loads", l.id)}><span><strong>{place(l)}</strong><span className="dim">{[step(l) < 4 ? near(l.date) : near(deliveredOn(l)), l.broker].filter(Boolean).join(", ")}</span></span><span className="r"><span className="num r24">{fromCents(b ? b.owed || b.total : cents(l.rate))}</span><span className={tone} style={{ display: "block", fontSize: 14 }}>{text}</span></span></button></li>; })}</ul>;

  const owedNow = () => { const list = loads.map(bill).filter((b) => b?.owed > 0); return { total: list.reduce((s, b) => s + b.owed, 0), late: list.filter((b) => b.late).reduce((s, b) => s + b.owed, 0) }; };
  const MoneyCard = () => {
    if (locked("loads")) return null;
    const o = owedNow();
    return <div className="card"><p className="dim">Brokers owe you</p><div className="num">{fromCents(o.total)}</div>{o.late > 0 && <p className="bad">{fromCents(o.late)} of it is late</p>}<div className="wrap">{o.total > 0 && <button onClick={() => go("loads")}>See who</button>}{!locked("check") && <button onClick={() => go("check")}>Broker pay check</button>}</div></div>;
  };

  const Today = () => {
    const { now, next } = nowAndNext(loads), done = loads.filter((l) => [4, 5].includes(step(l)) && deliveredOn(l) === today), list = [...now, ...done];
    const active = loads.filter((l) => step(l) < 4), owed = owedNow(), first = now[0];
    const numbers = Numbers(active.length > 0 && { label: "Miles booked", value: num(active.reduce((m, l) => m + allMiles(l), 0)), note: `On ${s_(active.length, "load")}` },
      first && settings.loadRules && { label: "This load leaves you", value: fromCents(Math.round((shouldPay(first).total - costOf(rules, allMiles(first))) / 100) * 100), note: `At ${perMile(parseFloat(rules.cost) || 0)} a mile` },
      { label: "Brokers owe you", value: fromCents(Math.round(owed.total / 100) * 100), note: owed.late > 0 ? `${fromCents(owed.late)} is late` : owed.total > 0 ? "None of it is late" : "Nothing is waiting", onClick: () => go("loads") });
    return (
      <>
        {Top()}
        {!list.length && numbers}
        {Setup()}
        <div className="two">
          <section className="stack">
            {locked("loads") ? Locked({ what: "Loads", id: "loads" }) : <>
              {!mustSetup && !list.length && <div className="card"><strong>No load booked</strong><p className="dim">Check what a load leaves you before you take it. Booking it saves the rest.</p></div>}
              <div className="grid">{list.map(Card)}</div>
              {list.length > 0 && numbers}
              <div className="wrap"><button className={now.length || mustSetup ? "" : "main"} onClick={() => go("calc")}>Check a load before you take it</button><button onClick={() => setOpen({ form: "load" })}>Book a load</button></div>
              {next.length > 0 && <><h2>Next loads</h2>{Rows({ list: next })}</>}
            </>}
          </section>
          <Attention />
        </div>
      </>
    );
  };

  const attention = () => {
    const list = [];
    if (!locked("loads")) loads.forEach((l) => {
      const n = step(l), b = bill(l), to = ["loads", l.id];
      if (b?.late) list.push({ n: -b.late, label: `${l.broker || "A broker"} owes ${fromCents(b.owed)}${l.ref ? `, load ${l.ref}` : `, ${place(l)}`}`, text: `${s_(b.late, "day")} late`, tone: "bad", to });
      if (n === 4 || n === 5) list.push({ n: 1, label: `${place(l)}, ${low(near(deliveredOn(l)))}`, text: n === 4 ? "Add the signed paper" : "Make the bill", tone: "warn", to });
    });
    const tax = !locked("compliance") && iftaDue(filings, filingStatus);
    if (tax) list.push({ n: daysUntil(tax), label: "Fuel tax (IFTA), if you cross state lines", text: `Due ${fmt(tax)}`, tone: "warn", to: ["compliance"] });
    return list;
  };

  // ── Loads ──
  const Loads = () => {
    const l = p.subScreen && byId(p.subScreen); if (l) return Load(l);
    const owed = owedNow(), newest = [...loads].sort((a, b) => deliveredOn(b).localeCompare(deliveredOn(a)));
    const groups = [["Working on", [...newest].reverse().filter((l) => step(l) < 4)], ["Ready to bill", newest.filter((l) => [4, 5].includes(step(l)))], ["Waiting for payment", newest.filter((l) => step(l) === 6).sort((a, b) => bill(b).late - bill(a).late)], ["Paid", newest.filter((l) => step(l) === 7).slice(0, 60)]].filter(([, g]) => g.length);
    return (
      <>
        <Hero title="Loads" side={<button onClick={() => setOpen({ form: "load" })}>Book a load</button>} big={owed.total > 0 ? fromCents(Math.round(owed.total / 100) * 100) : null} sub={owed.total > 0 ? `Brokers owe you${owed.late > 0 ? `, ${fromCents(owed.late)} is late` : ""}` : "From booked to paid"} />
        <button className="main" onClick={() => go("calc")}>Check a load before you take it</button>
        {!groups.length && <p className="dim">No loads yet. A load you book shows here until the broker has paid.</p>}
        <div className="grid">{groups.map(([title, g]) => <section className="stack" key={title}><h2>{title}</h2>{Rows({ list: g })}</section>)}</div>
      </>
    );
  };
  const Load = (l) => {
    const n = step(l), b = bill(l), s = shouldPay(l), cost = costOf(rules, allMiles(l)), income = b?.paid ? b.got : s.total, waits = ["pickup", "delivery"].map((k) => [k, waitAt(l, k)]).filter(([, w]) => w?.left && w.over > 0);
    const times = [["Pick up", l.date, l.pickupTime], [1], [2], ["Deliver", l.toDate, l.toTime], [3], [4]];
    return (
      <>
        <Hero back={<div className="row"><button onClick={() => go("loads")}>‹ Loads</button><button onClick={() => setOpen({ form: "load", id: l.id })}>Edit</button></div>} title={place(l)} sub={[STEPS[n], l.broker, l.ref && `load ${l.ref}`].filter(Boolean).join(", ")} />
        {b?.late > 0 && <p className="bad">{fromCents(b.owed)} is {s_(b.late, "day")} late.</p>}
        {(n === 1 || n === 3) && <Waiting load={l} where={n === 1 ? "pickup" : "delivery"} />}
        <div className="wrap">{Next(l)}{n === 6 && <button onClick={() => setOpen({ form: "sharebill", id: l.id })}>Share the bill</button>}{tel(l) && <a className="btn" href={`tel:${tel(l)}`}>Call the broker</a>}</div>
        <div className="two">
          <section className="stack">
            <h2>Trip</h2>
            <ul className="li">{times.map(([k, day, time]) => day !== undefined
              ? <li key={k}><div className="in"><strong>{k}</strong><span className="r">{near(day)}{time ? `, ${clock(time)}` : ""}</span></div></li>
              : l.at?.[k] && <li key={k}><button onClick={() => setOpen({ form: "times", id: l.id })}><span>{STEPS[k]}</span><span className="r dim">{l.at[k].slice(0, 10) === (k < 3 ? l.date : l.toDate) ? "" : `${fmt(l.at[k])}, `}{clock(l.at[k])}</span></button></li>)}
              {waits.map(([k, w]) => <li key={`w${k}`}><div className="in"><span>Waited past the free time at {k}</span><span className="r warn">{long(w.over)}</span></div></li>)}</ul>
            {waits.some(([, w]) => w.over > 720) && <p className="warn">That is a long wait. If a tap was forgotten, tap a time to fix it.</p>}
            <p className="dim">{[`${num(l.miles || 0)} miles loaded, ${num(l.empty || 0)} empty`, l.cargo, l.vehicleName, nameOf(l)].filter(Boolean).join(", ")}</p>
            <h2>Papers</h2>
            {l.papers?.length > 0 && <div className="card">{l.papers.map((d) => <div className="stack" key={d.id}><span>{d.kind === "rate" ? "Rate sheet" : "Signed delivery paper"}</span><Photo id={d.id} getFile={p.getFile} alt={d.kind === "rate" ? "The rate sheet" : "The signed delivery paper"} /></div>)}</div>}
            <div className="wrap"><button onClick={() => setOpen({ form: "loadpaper", id: l.id, kind: "rate" })}>Add the rate sheet</button>{n > 4 && <button onClick={() => setOpen({ form: "loadpaper", id: l.id, kind: "signed" })}>Add a signed paper</button>}</div>
          </section>
          <section className="stack">
            <div className="card"><h2>The broker should pay</h2><div className="kv"><span>Rate</span><span>{fromCents(s.rate)}</span>{s.stops > 0 && <><span>{s_(parseFloat(l.extraStops), "extra stop")}</span><span>{fromCents(s.stops)}</span></>}{s.wait > 0 && <><span>Waiting</span><span>{fromCents(s.wait)}</span></>}{s.other > 0 && <><span>Other charges</span><span>{fromCents(s.other)}</span></>}<strong>Total</strong><strong>{fromCents(s.total)}</strong></div>
              {b && <><div className="kv"><span>Billed {b.inv.issueDate ? fmt(b.inv.issueDate) : ""}</span><span>{fromCents(b.total)}</span>{b.payments.length ? b.payments.flatMap((r) => [<span key={r.id}>Paid {fmt(r.date)}</span>, <span key={`${r.id}$`}>{fromCents(cents(r.amount))}</span>]) : b.paid ? <><span>Paid {b.inv.paidDate ? fmt(b.inv.paidDate) : ""}</span><span>{fromCents(b.got)}</span></> : null}</div>
                {b.short > 0 && <p className="bad">They paid {fromCents(b.short)} less than the bill.</p>}
                {b.payments.length === 0 && !b.paid ? <button onClick={() => setOpen({ form: "bill", id: l.id })}>Change the bill</button> : b.payments.length > 0 && <button onClick={() => { const ids = b.payments.map((r) => r.id); change({ revenue: (list) => list.filter((r) => !ids.includes(r.id)), invoices: (list) => list.map((i) => (i.id === b.inv.id ? { ...i, status: "open", paidDate: "" } : i)) }, "Payment removed"); }}>Remove the payment</button>}</>}</div>
            <div className="card"><p className="dim">You keep about</p><div className={`num ${income < cost ? "bad" : ""}`}>{income < cost ? "−" : ""}{fromCents(Math.abs(income - cost))}</div><p>After {fromCents(cost)} to run {s_(allMiles(l), "mile")} at {perMile(parseFloat(rules.cost) || 0)} a mile.</p>{allMiles(l) > 0 && <p className="dim">It pays {perMile(income / 100 / allMiles(l))} for every mile, empty ones too.</p>}</div>
          </section>
        </div>
      </>
    );
  };

  const CalcPage = () => <Calc rules={rules} records={costFromRecords(expenses, loads)} readLoad={p.readLoad} back={() => go("loads")} onNumbers={() => setOpen({ form: "numbers" })} onBook={(start) => setOpen({ form: "load", start })} />;

  // ── What brokers should pay against what they paid, by the month the load was delivered ──
  const Check = () => {
    const back = Math.max(0, parseInt(p.subScreen) || 0), w = payMonth(today, back);
    const list = loads.filter((l) => step(l) >= 4 && deliveredOn(l) >= w.start && deliveredOn(l) <= w.end).sort((a, b) => deliveredOn(b).localeCompare(deliveredOn(a))).map((l) => ({ l, s: shouldPay(l), b: bill(l) }));
    const sum = (f) => list.reduce((n, y) => n + (f(y) || 0), 0), total = sum((y) => y.s.total), got = sum((y) => y.b?.got), own = sum(({ l }) => priceOf(rules, allMiles(l), l.extraStops));
    const missing = sum((y) => (y.b?.paid ? Math.max(0, y.s.total - y.b.got) : 0)), stats = brokerStats(loads.filter((l) => step(l) >= 4), invoices, revenue);
    return (
      <>
        <Hero back={<div><button onClick={() => go("money")}>‹ Money</button></div>} big={fromCents(Math.round(total / 100) * 100)} sub="Brokers should pay">
        <div className="day"><button aria-label="Month before" onClick={() => go("check", String(back + 1))}>‹</button><h1>{["This month", "Last month"][back] || fmt(w.start, { month: "long", year: "numeric" })}</h1><button aria-label="Month after" disabled={!back} onClick={() => go("check", String(back - 1))}>›</button></div></Hero>
        <p className="dim">Broker pay check, {s_(list.length, "load")} delivered {fmt(w.start)} to {fmt(w.end)}.</p>
        <div className="two">
          <section className="stack">
            <div className="card"><h2>Brokers should pay</h2><div className="kv"><span>Rates you agreed to</span><span>{fromCents(sum((y) => y.s.rate))}</span><span>Extra stops</span><span>{fromCents(sum((y) => y.s.stops))}</span><span>Waiting past the free time</span><span>{fromCents(sum((y) => y.s.wait))}</span>{sum((y) => y.s.other) > 0 && <><span>Other charges</span><span>{fromCents(sum((y) => y.s.other))}</span></>}<strong>Total</strong><strong>{fromCents(total)}</strong><span>They paid so far</span><span>{fromCents(got)}</span></div>
              {list.length > 0 && <p className={missing ? "bad" : "dim"}>{missing ? `${fromCents(missing)} is missing from loads marked paid.` : got >= total ? "Everything is paid." : `${fromCents(total - got)} is still to come.`}</p>}</div>
            {list.length > 0 && <ul className="li">{list.map(({ l, s, b }) => { const gap = b?.paid ? s.total - b.got : 0; return <li key={l.id}><button onClick={() => go("loads", l.id)}><span><strong>{place(l)}</strong><span className="dim">{[l.broker, near(deliveredOn(l))].filter(Boolean).join(", ")}</span></span><span className="r"><span className="num r24">{fromCents(s.total)}</span><span className={gap > 0 ? "bad" : b?.paid ? "ok" : b?.late ? "bad" : "dim"} style={{ display: "block", fontSize: 14 }}>{gap > 0 ? `Short ${fromCents(gap)}` : b?.paid ? "Paid" : !b ? "Not billed" : b.late ? `${s_(b.late, "day")} late` : b.got ? `${fromCents(b.owed)} left` : "Billed"}</span></span></button></li>; })}</ul>}
          </section>
          <section className="stack">
            <div className="card"><h2>What this work was worth to you</h2>{list.length > 0 ? <><p className="dim">Your own price for these miles and stops</p><div className="num">{fromCents(own)}</div><p className={total >= own ? "ok" : "bad"}>{total >= own ? `Brokers agreed to ${fromCents(total - own)} more than that.` : `Brokers agreed to ${fromCents(own - total)} less than that.`}</p></> : <p className="dim">This fills in when a load is delivered.</p>}
              <p className="dim">{perMile((parseFloat(rules.cost) || 0) + (parseFloat(rules.keep) || 0))} for each mile, empty ones too{rules.stop > 0 ? `, and ${fromCents(cents(rules.stop))} for each extra stop` : ""}.</p><button onClick={() => setOpen({ form: "numbers" })}>Change your numbers</button></div>
            {stats.length > 0 && <><h2>Your brokers</h2><ul className="li">{stats.slice(0, 30).map((y) => <li key={y.name}><div className="in"><span><strong>{y.name}</strong><span className="dim">{s_(y.loads, "load")}{y.perMile ? `, ${perMile(y.perMile)} a loaded mile` : ""}{y.owed ? `, owes ${fromCents(y.owed)}` : ""}</span></span><span className={`r ${y.short ? "bad" : "dim"}`}>{y.short ? `Short ${fromCents(y.short)}` : y.days == null ? "Not paid yet" : `Pays in ${s_(y.days, "day")}`}</span></div></li>)}</ul></>}
          </section>
        </div>
      </>
    );
  };

  // ── Panels. Returns nothing for the panels every type shares. ──
  const form = () => {
    const o = open, gone = <Sheet title="This was removed" onClose={close}><p>Someone deleted this while you had it open.</p></Sheet>;
    if (o.form === "numbers") return <Sheet key="numbers" title="Your numbers" onClose={close} onSave={(f) => {
      const own = { cost: f.num("cost"), keep: f.num("keep"), free: f.num("free"), wait: f.num("wait"), stop: f.num("stop"), days: f.num("days") };
      if (!(own.cost > 0)) return "Enter your cost for a mile, such as 1.85.";
      if (Object.values(own).some(Number.isNaN) || !whole(own.days)) return "Use plain numbers, such as 50.";
      setSettings((s) => ({ ...s, loadRules: { ...own, free: own.free ?? 0, days: own.days ?? 30 } })); say("Numbers saved");
    }}>
      <Num name="cost" label="Your cost to run a mile" value={rules.cost} />
      <p className="dim">Fuel, repairs, truck payment, insurance and driver pay for a month, divided by that month’s miles.</p>
      <Num name="keep" label="What you want to keep for each mile (optional)" value={rules.keep} />
      <Num name="stop" label="What an extra stop is worth to you (optional)" value={rules.stop} />
      <div className="acts"><Num name="free" label="Free waiting hours" value={rules.free} /><Num name="wait" label="Waiting pay per hour" value={rules.wait} /></div>
      <Text name="days" label="Days brokers get to pay" inputMode="numeric" value={rules.days} />
      <p className="dim">New loads start with these. Waiting pay can be changed on each load, because every rate sheet is different.</p>
    </Sheet>;
    if (o.form === "load") {
      const old = o.id != null ? byId(o.id) : null; if (o.id != null && !old) return gone;
      const g = o.start || {}, iso = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ""), time = (t) => (/^\d{2}:\d{2}$/.test(t) ? t : ""), last = loads[0];
      const v = old || { origin: g.origin, destination: g.destination, date: iso(g.pickupDate) || today, pickupTime: time(g.pickupTime), toDate: iso(g.deliveryDate), toTime: time(g.deliveryTime), rate: g.rate, miles: g.miles, empty: g.empty, extraStops: g.stops, broker: g.brokerName, brokerPhone: g.brokerPhone, ref: g.reference, cargo: g.commodity, free: rules.free, waitRate: rules.wait, stopPay: "", vehicleName: last?.vehicleName || trucks[0]?.name, driverId: last?.driverId ?? "" };
      const truckList = [...new Set([...trucks.map((t) => t.name), old?.vehicleName].filter(Boolean))], who = drivers.filter((d) => d.status === "active" || eq(d.id, old?.driverId));
      return <Sheet key={`load${o.id}`} title={old ? "Edit load" : "Book a load"} save={old ? "Save" : "Book it"} onClose={close} onSave={(f) => {
        const own = { origin: f.get("from"), destination: f.get("to"), date: f.get("date"), pickupTime: f.get("pt"), toDate: f.get("toDate") || f.get("date"), toTime: f.get("dt"), broker: f.get("broker"), brokerPhone: f.get("phone"), ref: f.get("ref"), cargo: f.get("cargo"), vehicleName: truckList.length > 1 ? f.get("truck") : old?.vehicleName || truckList[0] || "" };
        const nums = { rate: f.num("rate"), miles: f.num("miles"), empty: f.num("empty"), extraStops: f.num("stops"), free: f.num("free"), waitRate: f.num("wait"), stopPay: f.num("stopPay") };
        if (!own.origin || !own.destination) return "Enter where you pick up and deliver.";
        if (!(nums.rate > 0)) return "Enter what the load pays, such as 1450.";
        if (!(nums.miles > 0)) return "Enter the miles with the load, such as 385.";
        if (Object.values(nums).some(Number.isNaN) || !whole(nums.extraStops)) return "Use plain numbers for miles, stops and pay, such as 50.";
        if (!own.date) return "Pick the pickup day.";
        if (own.toDate < own.date || (own.toDate === own.date && own.toTime && own.pickupTime && own.toTime <= own.pickupTime)) return "The delivery should be after the pickup. Check the days and times.";
        const d = person(f.get("driver")), known = brokers.find((b) => b.name.trim().toLowerCase() === own.broker.toLowerCase());
        Object.assign(own, Object.fromEntries(Object.entries(nums).map(([k, n]) => [k, n ?? ""])), { broker: known?.name || own.broker, brokerPhone: own.brokerPhone || known?.phone || "", driverId: d?.id ?? "", driverName: d?.name || "" });
        change({
          dispatches: (list) => (old ? list.map((y) => (y.id === old.id ? { ...y, ...own } : y)) : [{ id: `load-${newId()}`, routeName: "", stops: "", packages: "", notes: "", createdDate: today, status: "assigned", step: 0, at: {}, papers: [], ...own }, ...list]),
          ...(own.broker && !known && !locked("brokers") && { brokers: (list) => [...list, { id: newId(), name: own.broker, phone: own.brokerPhone, email: "", paySpeed: "", rating: 3, notes: "", blacklisted: false }] }),
        }, known?.blacklisted ? `Saved. Careful: you marked ${known.name} as a broker to avoid.` : old ? "Saved" : "Load booked");
        if (!old && p.screen === "calc") go("loads");
      }}>
        <div className="acts"><Text name="from" label="Pick up in" maxLength={60} placeholder="Greenville, SC" value={v.origin} /><Text name="to" label="Deliver to" maxLength={60} placeholder="Atlanta, GA" value={v.destination} /></div>
        <div className="acts"><Text name="date" label="Pickup day" type="date" value={v.date} /><Text name="pt" label="Pickup time" type="time" value={v.pickupTime} /></div>
        <div className="acts"><Text name="toDate" label="Delivery day" type="date" value={v.toDate} /><Text name="dt" label="Delivery time" type="time" value={v.toTime} /></div>
        <Num name="rate" label="What the load pays" value={v.rate} />
        <div className="acts"><Num name="miles" label="Loaded miles" value={v.miles} /><Num name="empty" label="Empty miles" value={v.empty} /></div>
        <Text name="broker" label="Broker" maxLength={60} list="brokers" value={v.broker} /><datalist id="brokers">{brokers.filter((b) => !b.blacklisted).map((b) => <option key={b.id} value={b.name} />)}</datalist>
        <div className="acts"><Text name="phone" label="Broker’s phone" type="tel" value={v.brokerPhone} /><Text name="ref" label="Load number" maxLength={40} value={v.ref} /></div>
        {truckList.length > 1 && <Choice name="truck" label="Truck" value={[v.vehicleName]} options={truckList.map((t) => [t, t])} />}
        {who.length > 0 && <Choice name="driver" label="Who drives" value={[v.driverId ?? ""]} options={[...who.map((d) => [d.id, d.name]), ["", who.some((d) => d.job === "Owner") ? "Nobody yet" : "Me"]]} />}
        <details><summary>Extra stops, waiting pay and cargo</summary>
          <div className="acts"><Text name="stops" label="Extra stops" inputMode="numeric" value={v.extraStops} /><Num name="stopPay" label="Pay for each" value={v.stopPay} /></div>
          <div className="acts"><Num name="free" label="Free waiting hours" value={v.free} /><Num name="wait" label="Waiting pay per hour" value={v.waitRate} /></div>
          <p className="dim">These are on the rate sheet for this load. Only fill in pay for each stop if it comes on top of the rate.</p>
          <Text name="cargo" label="What you are hauling" maxLength={60} value={v.cargo} />
        </details>
        {old && !bill(old) && <button type="button" onClick={() => { close(); change({ dispatches: editLoad(old.id, { status: "cancelled" }) }, "Load cancelled. If the broker owes you for it, add that as money in."); go("loads"); }}>This load was cancelled</button>}
      </Sheet>;
    }
    if (!["times", "loadpaper", "bill", "sharebill", "paid"].includes(o.form)) return null;
    const l = byId(o.id); if (!l) return gone;
    const b = bill(l);
    if (o.form === "times") return <Sheet key="times" title="Fix the times" onClose={close} onSave={(f) => {
      const at = { ...l.at }; let last = "";
      for (const k of [1, 2, 3, 4]) if (at[k]) { const t = f.get(`t${k}`).slice(0, 16); if (!t) return "Every step needs a time."; if (t < last) return `${STEPS[k]} can’t be before the step above it.`; at[k] = last = t; }
      change({ dispatches: editLoad(l.id, { at }) }, "Times saved");
    }}>
      {[1, 2, 3, 4].filter((k) => l.at?.[k]).map((k) => <Text key={k} name={`t${k}`} label={STEPS[k]} type="datetime-local" value={l.at[k]} />)}
      {!b && l.step > 0 && <button type="button" onClick={() => { close(); change({ dispatches: (list) => list.map((d) => (d.id === l.id ? setStep(d, d.step - 1) : d)) }, `Back to: ${STEPS[l.step - 1].toLowerCase()}`); }}>Go back a step, to “{STEPS[l.step - 1]}”</button>}
    </Sheet>;
    if (o.form === "loadpaper") {
      const signed = o.kind === "signed";
      return <Sheet key={`paper${o.kind}`} title={signed ? "Add the signed paper" : "Add the rate sheet"} onClose={close} onSave={async (f) => {
        const file = f.file("photo"); let doc = null;
        if (!file && !(signed && l.step === 4)) return "Pick a photo.";
        if (file) {
          let url; try { url = await shrink(file, 1800); } catch { return "That photo could not be read. Try a JPG or PNG."; }
          const id = newId();
          if (!await p.saveFile(id, url)) return "The photo did not upload. Check your connection and try again.";
          doc = { id, name: `${signed ? "Signed paper" : "Rate sheet"}, ${l.ref ? `load ${l.ref}` : place(l)}`, type: signed ? "Bill of Lading (BOL)" : "Rate Confirmation", date: today, linkedTo: l.vehicleName || "", notes: "", fileName: "paper.jpg", fileSize: Math.round(url.length * 0.75), hasFile: true, createdDate: today };
        }
        change({
          dispatches: (list) => list.map((d) => (d.id !== l.id ? d : { ...(signed && d.step === 4 ? setStep(d, 5) : d), papers: [...(d.papers || []), ...(doc ? [{ id: doc.id, kind: o.kind }] : [])] })),
          ...(doc && { documents: (list) => [doc, ...list] }),
        }, signed ? "Saved. Now make the bill." : "Rate sheet saved");
      }}>
        <p className="dim">{signed ? "The delivery paper (bill of lading) the receiver signed. Brokers want it before they pay." : "The broker’s page with the rate, the waiting pay and the rules."}</p>
        <label className="f">Photo<input type="file" name="photo" accept="image/*" /></label>
        {signed && l.step === 4 && <p className="dim">You can save without a photo if you keep the paper itself.</p>}
      </Sheet>;
    }
    if (o.form === "bill") {
      const s = shouldPay(l), base = s.rate + s.stops, nextNumber = `INV-${Math.max(1000, ...invoices.map((i) => parseInt(String(i.invoiceNum || "").replace(/\D/g, "")) || 0).filter((n) => n < 1e8)) + 1}`;
      return <Sheet key="bill" title={b ? "Change the bill" : "Make the bill"} onClose={close} onSave={(f) => {
        const wait = f.num("wait") ?? 0, other = f.num("other") ?? 0, issueDate = f.get("sent"), dueDate = f.get("due");
        if (Number.isNaN(wait) || Number.isNaN(other)) return "Enter amounts as plain numbers, or leave them empty.";
        if (!issueDate || !dueDate) return "Pick both days.";
        if (dueDate < issueDate) return "The due day should be after the day you bill.";
        const amount = (base + cents(wait) + cents(other)) / 100, id = b ? b.inv.id : newId();
        const own = { clientName: l.broker || "Broker", amount, issueDate, dueDate, description: [l.ref && `Load ${l.ref}`, place(l)].filter(Boolean).join(", ") };
        change({
          invoices: (list) => (b ? list.map((i) => (i.id === id ? { ...i, ...own } : i)) : [{ id, invoiceNum: nextNumber, status: "open", notes: "", createdDate: today, ...own }, ...list]),
          dispatches: editLoad(l.id, { waitPay: wait, other, invoiceId: id }),
        }, `Bill saved, ${fromCents(cents(amount))}. Now share it with the broker.`);
      }}>
        <div className="kv"><span>Rate</span><span>{fromCents(s.rate)}</span>{s.stops > 0 && <><span>{s_(parseFloat(l.extraStops), "extra stop")}</span><span>{fromCents(s.stops)}</span></>}</div>
        <Num name="wait" label="Waiting pay" value={s.wait ? s.wait / 100 : ""} />
        <Num name="other" label="Other charges, such as unloading (optional)" value={l.other || ""} />
        <p className="dim">The broker has to agree to waiting and other charges. {s.wait > 0 && l.waitPay == null ? "The waiting pay was worked out from your times." : ""}</p>
        <div className="acts"><Text name="sent" label="Bill day" type="date" value={b?.inv.issueDate || today} /><Text name="due" label="Due" type="date" value={b?.inv.dueDate || dueIn(rules.days)} /></div>
        {b && <button type="button" onClick={() => { close(); change({ invoices: (list) => list.filter((i) => i.id !== b.inv.id), dispatches: editLoad(l.id, { invoiceId: null, waitPay: null }) }, "Bill removed"); }}>Remove the bill</button>}
      </Sheet>;
    }
    if (!b) return gone;
    if (o.form === "paid") return <PaidForm bill={b} broker={l.broker} today={today} onClose={close} onSave={(n, date, done) => change({
      revenue: (list) => [{ id: newId(), date, amount: n, description: [l.broker || "Broker", l.ref || place(l)].join(", "), vehicle: l.vehicleName || "", invoiceId: b.inv.id }, ...list],
      invoices: (list) => list.map((i) => (i.id === b.inv.id ? { ...i, status: done ? "paid" : "partial", paidDate: done ? date : "" } : i)),
    }, `${fromCents(cents(n))} added to money in`)} />;
    const s = shouldPay(l), extra = b.total - s.rate - s.stops, text = [
      `Invoice ${b.inv.invoiceNum}`, settings.companyName && `From: ${settings.companyName}`, `To: ${b.inv.clientName}`, l.ref && `Load number: ${l.ref}`, "",
      `${place(l)}`, `Picked up ${fmt(l.at?.[2] || l.date)}, delivered ${fmt(deliveredOn(l))}`, "", `Rate: ${fromCents(s.rate)}`, s.stops > 0 && `Extra stops (${l.extraStops}): ${fromCents(s.stops)}`,
      s.wait > 0 && extra === s.wait + s.other && `Waiting: ${fromCents(s.wait)}`, s.other > 0 && extra === s.wait + s.other && `Other charges: ${fromCents(s.other)}`, `Total: ${fromCents(b.total)}`, b.got > 0 && `Paid so far: ${fromCents(b.got)}`, b.inv.dueDate && `Due: ${fmt(b.inv.dueDate, { month: "long", day: "numeric", year: "numeric" })}`,
    ].filter((y) => y !== false && y != null).join("\n");
    const mail = brokers.find((y) => y.name === l.broker)?.email || "";
    return <Sheet key="share" title="Share the bill" onClose={close}>
      <pre>{text}</pre>
      <a className="btn main" href={`mailto:${encodeURIComponent(mail)}?subject=${encodeURIComponent(`Invoice ${b.inv.invoiceNum}${l.ref ? `, load ${l.ref}` : ""}`)}&body=${encodeURIComponent(text)}`}>Open in email</a>
      <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); say("Bill copied"); close(); } catch { say("Copying is blocked here. Press and hold the text to copy it."); } }}>Copy the text</button>
      <p className="dim">Nothing is sent until you send it. Attach the signed paper and the rate sheet.</p>
    </Sheet>;
  };
  const dueIn = (days) => { const d = new Date(); d.setDate(d.getDate() + (Number(days) || 30)); return stamp(d).slice(0, 10); };

  return { Today, Loads, Calc: CalcPage, Check, MoneyCard, attention, form };
}
