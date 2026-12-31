import { daysUntil, parseDay } from "../../dates.js";
import { addDays, cents, money as fromCents, perStopText } from "../../paySheet.js";
import { RATES, SCORE_LIMITS, STANDBY, addRoutes, callOut, canWork, copyRoutes, dayRoutes, drives, expectedPay, fillUsual, freeOn, giveRoute, isOut, lastRouteDay, payWeek, readRoutes, runOn, scoreRow, scoreWorries, setRoute, weekWork, worksOn } from "../../routeDay.js";
import { extrasIn, payMonth } from "../../tripDay.js";
import tripPages from "./TripPages.jsx";
import { Choice, Num, Sheet, Text } from "./ui.jsx";
import { Fleet, Hero } from "./Dash.jsx";

// What is different for FedEx Ground and Amazon: Today is a list of routes, People has a week view, and
// there is a page that checks what FedEx or Amazon paid. FedEx routes stay the same every day. Amazon routes
// are new each morning and leave in waves, and Amazon also has a scorecard. USPS uses the week view and the
// pay check from here, by the month. Its trips are in TripPages.jsx. SimplePages.jsx does everything else and passes
// its shared pieces in as x.

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const num = (n) => n.toLocaleString("en-US");
const s_ = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

const KIND = {
  fedex: { who: "FedEx", paper: "FedEx agreement", rates: "fedexRates", startsOn: 6, van: "truck" },
  amazon: { who: "Amazon", paper: "Amazon contract", rates: "amazonRates", startsOn: 0, van: "van" },
  usps: { who: "USPS", paper: "USPS contract", rates: "uspsRates", van: "truck" },
};
const clock = (t) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const low = (s) => s.replace(/^(Today|Tomorrow|Yesterday)$/, (m) => m.toLowerCase());

export default function routePages(x) {
  const { p, D, today, drivers, working, trucks, eq, names, near, fmt, go, locked, open, setOpen, close, say, change, changeRuns, doneText, newId, dayBar, Top, Numbers, truckKind, Setup, mustSetup, Attention, Locked, paidOnStops } = x;
  const { routes, dispatches, scheduleData, calloutLog, settlementLog, scorecardData, revenue, settings, setSettings } = p;
  const az = p.segment === "amazon", us = p.segment === "usps", { who: WHO, paper, van, ...kind } = KIND[p.segment];
  const put = az ? giveRoute : setRoute;
  const days = { scheduleData, calloutLog };
  const person = (id) => drivers.find((d) => eq(d.id, id));
  const rates = { startsOn: kind.startsOn, ...settings[kind.rates] };
  // USPS pays by the month and by the trip. The others pay by the week and by the route.
  const PER = us ? "month" : "week", UNIT = us ? "trip" : "route";
  const rateList = us ? [["fixed", "Fixed amount each month"], ["day", "For each trip"], ["stop", "For each stop"], ["mile", "For each mile"]] : RATES;
  const period = (back) => (us ? payMonth(today, back) : payWeek(today, rates.startsOn, back));
  const idOf = (w) => (us ? `month-${w.start.slice(0, 7)}` : `week-${w.start}`);
  const title = (w, back) => [`This ${PER}`, `Last ${PER}`][back] || (us ? fmt(w.start, { month: "long", year: "numeric" }) : `${fmt(w.start)} to ${fmt(w.end)}`);
  const extras = (w) => (us ? extrasIn(dispatches, w).map((d) => ({ ...d, label: `${d.routeName}, ${fmt(d.date)}${d.paper ? "" : " (paper missing)"}` })) : []);
  const labels = Object.fromEntries(rateList);
  const trips = us && tripPages({ ...x, days, person, clock, low, s_ });
  const hasRates = RATES.some(([k]) => rates[k] > 0);
  const entryFor = (w) => settlementLog.find((e) => e.weekEnding >= w.start && e.weekEnding <= w.end);

  const Today = () => {
    const rows = az ? dayRoutes(dispatches, D) : [];
    const board = az ? rows.map((d) => ({ r: { id: d.routeName, name: d.routeName, wave: d.wave || "" }, row: d, run: d.driverId ? d : null })) : routes.map((r) => ({ r, run: runOn(dispatches, D, r.name) }));
    const waves = az ? [...new Set(board.map((b) => b.r.wave))] : [null];
    const before = az && !rows.length ? lastRouteDay(dispatches, D) : null;
    const on = board.filter((b) => b.run), need = board.filter((b) => !b.run);
    const free = freeOn(drivers, D, dispatches, days).sort((a, b) => (b.job === STANDBY) - (a.job === STANDBY)), out = drivers.filter((d) => isOut(calloutLog, d.id, D));
    const loose = dispatches.filter((d) => d.date === D && d.status !== "cancelled" && !(az ? d.routeName : on.some((b) => b.run === d)));
    const later = daysUntil(D) > 0;
    const fill = (list) => fillUsual(list, D, routes, drivers, days);
    const canFill = !az && need.length > 0 && fill(dispatches).length > dispatches.length;
    const shown = az ? rows : on.map((b) => b.run);
    const sum = (k) => shown.reduce((n, d) => n + (parseInt(d[k]) || 0), 0);
    const setStatus = (r, run, status) => {
      if (status === "completed" && !(parseInt(run.stops) > 0)) return setOpen({ form: "run", route: r.id, finish: true });
      changeRuns((l) => put(l, D, r.name, person(run.driverId) || { id: run.driverId, name: run.driverName }, { status }), doneText(r.name, [run], status));
    };
    const finished = on.filter((b) => b.run.status === "completed"), stopsOf = (list) => list.reduce((n, d) => n + (parseInt(d.stops) || 0), 0), all = stopsOf(shown), done = stopsOf(finished.map((b) => b.run));
    const working_ = shown.length > 0 && !locked("dispatch");
    return (
      <>
        {Top({ value: `${finished.length} of ${board.length}`, label: "Routes done" })}
        {Setup()}
        {working_ && <Fleet title="On the road" kind={truckKind} words={["Not out", "Out", "Done"]} items={board.map(({ r, run }) => {
          const state = !run ? -1 : run.status === "completed" ? 2 : run.status === "in_progress" || run.status === "issue" ? 1 : 0, n = parseInt(run?.stops) || 0;
          return { id: r.id, name: r.name, state, note: !run ? "Needs a driver" : run.status === "issue" ? "Problem" : [["Not out", "Out", "Done"][state], n > 0 && state > 0 && s_(n, "stop")].filter(Boolean).join(", ") };
        })} />}
        {Numbers(working_ && (all > 0 ? { label: "Stops finished", value: `${num(done)} of ${num(all)}`, part: done / all } : { label: "Routes done", value: `${finished.length} of ${board.length}`, part: finished.length / board.length }), payTile())}
        <div className={`two ${working_ ? "dash" : ""}`}>
          <section className="stack">
            {locked("dispatch") ? <Locked what="Daily routes" id="dispatch" /> : (az || routes.length > 0) && working.length > 0 && <p className="dim">{shown.length ? `${s_(shown.length, "route")}, ${s_(sum("stops"), "stop")}, ${s_(sum("packages"), "package")}` : `No ${az ? "routes" : "drivers"} are set for ${low(near(D))} yet.`}</p>}
            {!locked("dispatch") && <>
              {az && !mustSetup && !rows.length && working.length > 0 && <div className="wrap"><button className="main" onClick={() => setOpen({ form: "paste" })}>Add the route list</button>{before && <button onClick={() => changeRuns((l) => copyRoutes(l, before, D, drivers, days), "Routes and drivers copied. Add the stops when you have them.")}>Same routes as {low(near(before))}</button>}</div>}
              {shown.length > 0 && need.length > 0 && <p className="bad">{s_(need.length, "route")} {need.length === 1 ? "needs" : "need"} a driver. {free.length ? `Free: ${names(free.map((d) => d.name))}` : "Nobody is free."}</p>}
              {canFill && <button className="main" onClick={() => changeRuns(fill, "Usual drivers filled in")}>Fill in the usual drivers</button>}
              {waves.map((w) => <div className="stack" key={w ?? "all"}>{w != null && <h2>{w ? `${clock(w)} wave` : "No wave time"}</h2>}<div className="grid board">{board.filter((b) => w == null || b.r.wave === w).map(({ r, run, row = run }) => (
                <article className="card" key={r.id} id={`run-${r.id}`}>
                  <div className="row"><div><h3>{r.name}</h3>{r.area && <p className="dim">{r.area}</p>}</div>{row && !later && <button aria-label={`${r.name}, ${row.stops || 0} stops, change`} onClick={() => setOpen({ form: "run", route: r.id })}>{parseInt(row.stops) > 0 ? s_(parseInt(row.stops), "stop") : "Add stops"}</button>}</div>
                  <button className="crew" onClick={() => setOpen({ form: "run", route: r.id })}>{run ? person(run.driverId)?.name || run.driverName : <span className={shown.length ? "bad" : "dim"}>{shown.length ? "Needs a driver" : "Tap to pick a driver"}</span>}
                    {run && <span className="dim" style={{ display: "block" }}>{[run.vehicleName || `No ${van} picked`, parseInt(run.packages) > 0 && s_(parseInt(run.packages), "package")].filter(Boolean).join(", ")}</span>}</button>
                  {run && !later && <div className="seg">{[["assigned", "Not out"], ["in_progress", "Out"], ["completed", "Done"]].map(([k, label]) => <button key={k} className={k} aria-pressed={run.status === k} onClick={() => run.status !== k && setStatus(r, run, k)}>{label}</button>)}</div>}
                  {row?.help?.length > 0 && <p className="dim">{names(row.help.map((h) => `${person(h.driverId)?.name || h.name} took ${s_(h.stops, "stop")}`))}</p>}
                  {az && run?.status === "in_progress" && !later && <button onClick={() => setOpen({ form: "help", route: r.id })}>Send help</button>}
                  {run?.status === "issue" && <p className="bad">A problem was reported on this route</p>}
                </article>
              ))}</div></div>)}
              {out.length > 0 && <p className="dim">Called out: {names(out.map((d) => d.name))}</p>}
              {shown.length > 0 && !need.length && free.length > 0 && <p className="dim">Free: {names(free.map((d) => d.name))}</p>}
              {loose.length > 0 && <><h2>Other runs</h2><ul className="li">{loose.map((d) => <li key={d.id}><button onClick={() => go("dispatch")}><span>{d.driverName}</span><span className="r dim">{d.routeName || d.vehicleName || "No route"}</span></button></li>)}</ul></>}
              {(az ? rows.length > 0 : routes.length > 0) && working.length > 0 && <><div className="wrap"><button onClick={() => setOpen({ form: "route" })}>Add a route</button>{az && <button onClick={() => setOpen({ form: "paste" })}>Paste a list</button>}</div><p className="dim">When a route is marked done, the driver’s day or stops go on the weekly pay sheet.</p></>}
            </>}
          </section>
          <Attention />
        </div>
      </>
    );
  };

  const attention = () => {
    const w = period(1);
    const talk = az && !locked("score") ? scores(1).filter((s) => s.worries.length && !s.talk).length : 0;
    const list = us ? trips.attention() : talk ? [{ n: 4, label: `${s_(talk, "person", "people")} to talk to`, text: "Scorecard", tone: "warn", to: ["score"] }] : [];
    return list.concat(!locked("check") && hasRates && weekWork(dispatches, w).runs > 0 && !(entryFor(w)?.amountDeposited > 0)
      ? [{ n: 3, label: `Check last ${PER}’s ${WHO} pay`, text: "Not checked", tone: "warn", to: ["check", "1"] }] : []);
  };

  // ── People, week view ──
  const Week = () => {
    const list = Array.from({ length: 7 }, (_, i) => addDays(today, i)), here = working.filter(drives);
    const lastDay = az && lastRouteDay(dispatches, addDays(today, 1)), need = us ? 0 : az ? (lastDay ? dayRoutes(dispatches, lastDay).length : 0) : routes.length;
    const toggle = (d, day) => change({ scheduleData: (s) => ({ ...s, availability: { ...s.availability, [d.id]: { ...s.availability?.[d.id], [day]: worksOn(s, d.id, day) ? "Unavailable" : "Available" } } }) });
    return (
      <>
        <p className="dim">Tap a day to switch someone between working and off. It repeats every week.{need > 0 && ` You ${az ? "last had" : "have"} ${s_(need, "route")}. Days in red are short of drivers.`}</p>
        <div className="card"><strong>Drivers working</strong><div className="week">{list.map((date) => { const n = here.filter((d) => canWork(d, date, days)).length; return <div key={date} className={n > 0 && n < need ? "bad" : ""}>{DAYS[parseDay(date).getDay()]}<b>{n}</b></div>; })}</div></div>
        <div className="grid">{here.map((d) => (
          <div className="card" key={d.id}><strong>{d.name}</strong><div className="week">{list.map((date) => {
            const day = parseDay(date).getDay();
            return <button key={date} aria-pressed={worksOn(scheduleData, d.id, day)} aria-label={`${d.name}, ${FULL[day]}`} onClick={() => toggle(d, day)}>{DAYS[day]}{isOut(calloutLog, d.id, date) && <small>Out</small>}</button>;
          })}</div></div>
        ))}</div>
      </>
    );
  };

  // ── Pay check ──
  const week = (back) => {
    const w = period(back), entry = entryFor(w);
    const work = { empty: 0, ...(entry?.typed || weekWork(dispatches, w)), extras: extras(w) }; // totals typed for the week win over the routes
    const old = entry && !entry.rates && !entry.typed; // typed on the older Settlement page
    const used = entry?.rates || rates;
    return { w, work, entry, old, ...(old ? { lines: [], total: cents(entry.expectedTotal) } : expectedPay(used, work, entry?.stopBonuses)) };
  };
  const did = (work) => [s_(work.stops, "stop"), !us && s_(work.packs, "package"), s_(work.miles, "mile")].filter(Boolean).join(", ");
  const Check = () => {
    const back = Math.max(0, parseInt(p.subScreen) || 0), { w, work, entry, old, lines, total } = week(back);
    const paid = entry && entry.amountDeposited !== "" ? cents(entry.amountDeposited) : null, gap = paid == null ? 0 : paid - total;
    return (
      <>
        <Hero back={<div><button onClick={() => go("money")}>‹ Money</button></div>} big={hasRates || entry ? fromCents(Math.round(total / 100) * 100) : null} sub={hasRates || entry ? `${WHO} should pay` : `${WHO} pay check`}>
        <div className="day"><button aria-label={`${us ? "Month" : "Week"} before`} onClick={() => go("check", String(back + 1))}>‹</button><h1>{title(w, back)}</h1><button aria-label={`${us ? "Month" : "Week"} after`} disabled={!back} onClick={() => go("check", String(back - 1))}>›</button></div></Hero>
        <p className="dim">{fmt(w.start)} to {fmt(w.end)}. {entry?.typed ? "Totals you typed: " : `${s_(work.runs, `finished ${UNIT}`)}, `}{did(work)}.</p>
        {work.empty > 0 && (!us || rates.stop > 0) && <p className="warn">{s_(work.empty, `finished ${UNIT}`)} {work.empty === 1 ? "has" : "have"} no stops entered, so this may be too low.</p>}
        {!hasRates && !entry ? <div className="card"><strong>Add your contract rates first</strong><p className="dim">What {WHO} pays you each {PER}, and for each {us ? "trip, stop or mile" : "route, stop, package or mile"}, if your contract has that. They are in your {paper}.</p><button className="main" onClick={() => setOpen({ form: "rates" })}>Add the rates</button></div> : (
          <div className="two">
            <section className="stack">
              <div className="card"><h2>{WHO} should pay</h2>
                <div className="kv">{old && <><span>From the older Settlement page</span><span>{fromCents(total)}</span></>}{lines.map((l) => [<span key={l.k}>{labels[l.k] || l.label}{l.times != null && l.k !== "fixed" && ` (${num(l.times)} × ${perStopText(l.rate)})`}</span>, <span key={`${l.k}$`}>{fromCents(l.pay)}</span>])}<strong>Total</strong><strong>{fromCents(total)}</strong></div></div>
              <div className="wrap"><button onClick={() => setOpen({ form: "rates" })}>Change the rates</button>{!old && <button onClick={() => setOpen({ form: "totals", back })}>{entry?.typed ? "Change the totals" : `Type the ${PER}’s totals`}</button>}</div>
              {!old && <p className="dim">{entry?.typed ? `This ${PER} uses the totals you typed, not your ${UNIT}s.` : us ? "Trips, stops and miles come from trips that arrived. You can also type the totals for the month." : "Stops, packages and miles come from routes marked done. You can also type the totals for the week."}</p>}
              {work.extras.some((d) => !d.paper) && <><h2>Papers you still need</h2><ul className="li">{work.extras.filter((d) => !d.paper).map((d) => <li key={d.id}><button onClick={() => setOpen({ form: "paper", id: d.id, k: "paper" })}><span><strong>{d.routeName}</strong><span className="dim">{near(d.date)}, {fromCents(cents(d.extra))}</span></span><span className="r bad">Missing</span></button></li>)}</ul></>}
            </section>
            <section className="stack"><div className="card"><h2>{WHO} paid</h2>
              {paid == null ? <p className="dim">{back ? "Enter the deposit to see if it matches." : "When the deposit arrives, enter it here to see if it matches."}</p> : <><div className="num huge">{fromCents(paid)}</div>
                <p className={gap < -100 ? "bad" : "ok"}>{gap < -100 ? `${fromCents(-gap)} less than expected. Compare it with your ${WHO} statement.` : gap > 100 ? `${fromCents(gap)} more than expected` : "It matches"}</p></>}
              <button className={paid == null ? "main" : ""} onClick={() => setOpen({ form: "deposit", back })}>{paid == null ? "Enter what they paid" : "Change it"}</button>
            </div></section>
          </div>
        )}
      </>
    );
  };
  // The pay so far on the dashboard, once the owner has typed the contract rates.
  const payTile = () => { const { w, total } = !locked("check") && hasRates ? week(0) : {}; return w && { label: `${WHO} pay so far`, value: fromCents(Math.round(total / 100) * 100), note: `${fmt(w.start)} to ${fmt(w.end)}`, onClick: () => go("check") }; };
  const MoneyCard = () => {
    if (locked("check")) return null;
    const { total } = week(0);
    return <div className="card"><div className="row"><span><strong>{WHO} pay this {PER}</strong><span className="dim">{hasRates ? `So far, from finished ${UNIT}s` : "Add your contract rates to see it"}</span></span>{hasRates && <span className="num">{fromCents(total)}</span>}</div><button onClick={() => go("check")}>{hasRates ? "Check it against what they paid" : "Set it up"}</button></div>;
  };

  // ── Amazon scorecard ──
  const scores = (back) => {
    const row = scoreRow(scorecardData, payWeek(today, 0, back));
    return drivers.filter((d) => row?.people?.[d.id] || (d.status === "active" && drives(d))).map((d) => { const s = row?.people?.[d.id]; return { d, s, worries: scoreWorries(s), talk: row?.talks?.[d.id] }; });
  };
  const Score = () => {
    const back = Math.max(0, parseInt(p.subScreen ?? 1) || 0), w = payWeek(today, 0, back), row = scoreRow(scorecardData, w), list = scores(back), has = list.filter((x) => x.s);
    const avg = (k) => { const l = has.filter((x) => x.s[k] != null); return l.length ? `${Math.round(l.reduce((n, x) => n + x.s[k], 0) / l.length * 10) / 10}%` : "–"; };
    const line = ({ d, s, worries, talk }) => <li key={d.id}><button onClick={() => setOpen({ form: "score", id: d.id, back })}><span><strong>{d.name}</strong>{worries.length > 0 && <span className="dim">{worries.join(", ")}</span>}{talk && <span className="dim">“{talk}”</span>}</span><span className={`r ${!worries.length ? "dim" : talk ? "ok" : "warn"}`}>{!s ? "Add" : worries.length ? (talk ? "Talked" : "Not yet") : s.dcr != null ? `${s.dcr}% delivered` : "Change"}</span></button></li>;
    const group = (title, l) => l.length > 0 && <><h2>{title}</h2><ul className="li">{l.map(line)}</ul></>;
    return (
      <>
        <Hero back={<div><button onClick={() => go("more")}>‹ More</button></div>} big={has.length ? avg("dcr") : null} sub={has.length ? "Packages delivered" : "Driver scorecard"}>
        <div className="day"><button aria-label="Week before" onClick={() => go("score", String(back + 1))}>‹</button><h1>{["This week", "Last week"][back] || `${fmt(w.start)} to ${fmt(w.end)}`}</h1><button aria-label="Week after" disabled={!back} onClick={() => go("score", String(back - 1))}>›</button></div></Hero>
        <p className="dim">Driver scorecard, {fmt(w.start)} to {fmt(w.end)}</p>
        <div className="two">
          <section className="stack">
            {!has.length && <p className="dim">Copy each driver’s numbers from your Amazon scorecard. This page then shows who to talk to and about what.</p>}
            {group("Talk to these people first", list.filter((x) => x.worries.length))}{group("Doing well", has.filter((x) => !x.worries.length))}{group("No numbers yet", list.filter((x) => !x.s))}
            <p className="dim">Someone is flagged under {SCORE_LIMITS.dcr}% delivered, under {SCORE_LIMITS.pod}% photos, or with {SCORE_LIMITS.safety} or more safety events.</p>
          </section>
          <section className="stack">
            {has.length > 0 && <div className="card"><h2>Average of your drivers</h2><div className="kv"><span>Packages delivered</span><strong>{avg("dcr")}</strong><span>Delivery photo taken</span><strong>{avg("pod")}</strong><span>Safety events, all drivers</span><strong>{has.reduce((n, x) => n + (x.s.safety || 0), 0)}</strong></div></div>}
            <div className="card"><strong>Company scorecard</strong><p className="dim">Fill it in from a photo or PDF, and see past weeks.</p><button onClick={() => { p.setScorecardWeek(row?.week || w.start); go("scorecard"); }}>Open it</button></div>
          </section>
        </div>
      </>
    );
  };

  // ── Panels. Returns nothing for the panels every type shares. ──
  const form = () => {
    const o = open, gone = <Sheet title="This was removed" onClose={close}><p>Someone deleted this while you had it open.</p></Sheet>;
    if (us) { const f = trips.form(o); if (f) return f; }
    if (o.form === "run") {
      const row = az ? runOn(dispatches, D, o.route) : null, r = az ? row && { id: row.routeName, name: row.routeName, driverId: "" } : routes.find((y) => eq(y.id, o.route)); if (!r) return gone;
      const run = az ? (row.driverId ? row : null) : runOn(dispatches, D, r.name), has = run || row, later = daysUntil(D) > 0;
      const where = (d) => dispatches.find((y) => y.date === D && y.status !== "cancelled" && y !== run && eq(y.driverId, d.id));
      const text = (d) => { const y = where(d); return isOut(calloutLog, d.id, D) ? "Called out" : y ? `${y.status === "completed" ? "Finished" : "On"} ${y.routeName || y.vehicleName || "a run"}` : !canWork(d, D, days) ? "Off this day" : eq(d.id, r.driverId) ? "Usual driver" : d.job === STANDBY ? "On standby" : "Free"; };
      const rank = (d) => (run && eq(run.driverId, d.id) ? 0 : { "Usual driver": 1, "On standby": 1, Free: 2 }[text(d)] || (text(d) === "Called out" ? 5 : text(d) === "Off this day" ? 4 : 3));
      const list = drivers.filter((d) => (d.status === "active" && (!az || drives(d))) || (run && eq(run.driverId, d.id))).sort((a, b) => rank(a) - rank(b));
      const truckList = [...new Set([...trucks.map((t) => t.name), run?.vehicleName].filter(Boolean))];
      const who = run && (person(run.driverId)?.name || run.driverName);
      return <Sheet key={`run${r.id}`} title={o.finish ? `${r.name} is done` : r.name} save={o.finish ? "Mark done" : "Save"} onClose={close} onSave={(f) => {
        const d = o.finish ? person(run.driverId) || { id: run.driverId, name: run.driverName } : person(f.get("driver")) || (run && eq(f.get("driver"), run.driverId) ? { id: run.driverId, name: run.driverName } : null);
        const n = later ? null : f.num("stops"), k = later ? null : f.num("packages"), mi = later ? null : f.num("miles");
        if ([n, k, mi].some((v) => v != null && !(v >= 0 && v % 1 === 0))) return "Enter stops, packages and miles as whole numbers, such as 120.";
        if (!d && az) { changeRuns((l) => put(l, D, r.name, null, { stops: n ?? "", packages: k ?? "", miles: mi ?? "" }), run ? `${who} is off ${r.name}` : "Saved"); return; }
        if (!d) { if (run) changeRuns((l) => setRoute(l, D, r.name, null), `${who} is off ${r.name}`); else if (n || k) return "Pick a driver."; return; }
        const details = { ...(!o.finish && { vehicleName: f.get("truck") || "" }), ...(!later && { stops: n ?? "", packages: k ?? "", miles: mi ?? "" }), ...(o.finish && { status: "completed" }) };
        const status = details.status || run?.status;
        const learn = !az && !r.driverId && !o.finish; // the first driver picked becomes the usual one
        changeRuns((l) => put(l, D, r.name, d, details), o.finish ? doneText(r.name, [{ driverId: d.id, stops: n }], status) : run && eq(run.driverId, d.id) ? "Saved" : `${d.name} is on ${r.name}`,
          { only: o.finish || !run || !eq(run.driverId, d.id) ? undefined : paidOnStops, also: learn ? { routes: (l) => l.map((y) => (y.id === r.id ? { ...y, driverId: d.id, vehicle: y.vehicle || details.vehicleName } : y)) } : undefined });
      }}>
        {o.finish && <p className="dim">{who}, {low(near(D))}. The stops fill in the {WHO} pay check{paidOnStops(person(run?.driverId)) ? " and this driver’s pay" : ""}.</p>}
        {!later && <div className="acts"><Text name="stops" label="Stops" inputMode="numeric" value={has?.stops} /><Text name="packages" label="Packages" inputMode="numeric" value={has?.packages} /><Text name="miles" label="Miles" inputMode="numeric" value={has?.miles || r.miles} /></div>}
        {!o.finish && <>
          <Choice name="driver" label="Driver" value={[run ? run.driverId : ""]} options={[...list.map((d) => [d.id, d.name, text(d)]), ["", "Nobody yet"]]} />
          {truckList.length > 0 && <Choice name="truck" label={az ? "Van" : "Truck"} value={[run ? run.vehicleName : r.vehicle]} options={truckList.map((t) => [t, t])} />}
          {run && run.status !== "completed" && <button type="button" onClick={() => {
            close();
            const row = { id: `out-${D}-${run.driverId}`, date: D, driverId: run.driverId, driverName: who };
            changeRuns((l) => (az ? callOut(l, D, run.driverId) : l.filter((y) => !(y.date === D && eq(y.driverId, run.driverId) && y.status !== "completed"))), `${who} is marked as called out. Pick someone free.`, { also: { calloutLog: (l) => [row, ...l.filter((y) => y.id !== row.id)] } });
          }}>{who} called out</button>}
          {row?.help?.length > 0 && <button type="button" onClick={() => { close(); changeRuns((l) => l.map((y) => (y.id === row.id ? { ...y, help: [] } : y)), "Help removed", { only: () => true }); }}>Remove the help ({names(row.help.map((h) => h.name))})</button>}
          <button type="button" onClick={() => setOpen({ form: "route", id: r.id })}>Change this route</button>
        </>}
      </Sheet>;
    }
    if (o.form === "help") {
      const row = runOn(dispatches, D, o.route); if (!row?.driverId) return gone;
      const taken = (row.help || []).reduce((n, h) => n + h.stops, 0), left = (parseInt(row.stops) || 0) - taken;
      const busy = (d) => dispatches.find((y) => y.date === D && y.status !== "cancelled" && eq(y.driverId, d.id));
      const list = drivers.filter((d) => drives(d) && canWork(d, D, days) && !eq(d.id, row.driverId)).sort((a, b) => !!busy(a) - !!busy(b) || (b.job === STANDBY) - (a.job === STANDBY));
      return <Sheet key="help" title={`Send help to ${row.driverName}`} onClose={close} onSave={(f) => {
        const d = person(f.get("driver")), n = f.num("stops");
        if (!d) return "Pick who is helping.";
        if (!(n > 0) || n % 1) return "Enter how many stops they take, such as 20.";
        if (row.stops && n >= left) return left > 1 ? `Enter a number under ${left}.` : "All the stops on this route are already given away.";
        changeRuns((l) => l.map((y) => (y.id === row.id ? { ...y, help: [...(y.help || []).filter((h) => !eq(h.driverId, d.id)), { driverId: d.id, name: d.name, stops: n + ((y.help || []).find((h) => eq(h.driverId, d.id))?.stops || 0) }] } : y)), `${d.name} takes ${s_(n, "stop")} from ${row.routeName}`);
      }}>
        <p className="dim">{row.routeName}{row.stops ? `, ${s_(left, "stop")} on it now` : ""}. For people paid by the stop, these stops move to the person who takes them.</p>
        {list.length ? <Choice name="driver" label="Who is helping" options={list.map((d) => [d.id, d.name, busy(d) ? `On ${busy(d).routeName || busy(d).vehicleName || "a run"}` : d.job === STANDBY ? "On standby" : "Free"])} /> : <p className="bad">Nobody else is working this day.</p>}
        <Text name="stops" label="How many stops they take" inputMode="numeric" />
      </Sheet>;
    }
    if (o.form === "paste") return <Sheet key="paste" title={`Routes for ${low(near(D))}`} save="Add the routes" onClose={close} onSave={(f) => {
      const { routes: list, skipped } = readRoutes(f.get("list"));
      if (!list.length) return "No routes found. Put one on each line, starting with its number, such as CX12.";
      changeRuns((l) => addRoutes(l, D, list), `${s_(list.length, "route")} added. ${skipped.length ? `${s_(skipped.length, "line")} had no route number: ${skipped[0].slice(0, 40)}` : "Pick the drivers."}`);
    }}>
      <p className="dim">Paste or type one route on each line: the route number, wave time, stops, then packages. You can leave out what you don’t have.</p>
      <label className="f">Route list<textarea name="list" rows={7} placeholder={"CX12 9:40 AM 182 301\nCX15 9:40 AM 176 288"} /></label>
      <button type="button" onClick={() => setOpen({ form: "route" })}>Add one route instead</button>
    </Sheet>;
    if (o.form === "score") {
      const w = payWeek(today, 0, o.back), d = person(o.id), row = scoreRow(scorecardData, w), now = row?.people?.[o.id] || {}; if (!d) return gone;
      return <Sheet key={`score${o.id}`} title={d.name} onClose={close} onSave={(f) => {
        const dcr = f.num("dcr"), pod = f.num("pod"), safety = f.num("safety");
        if ([dcr, pod].some((n) => n != null && !(n >= 0 && n <= 100))) return "Enter percentages from 0 to 100, such as 98.9.";
        if (safety != null && !(safety >= 0 && safety % 1 === 0)) return "Enter the safety events as a whole number.";
        const empty = dcr == null && pod == null && safety == null, talk = f.get("talk");
        change({ scorecardData: (l) => {
          const cur = scoreRow(l, w) || { id: w.start, week: w.start }, { [o.id]: _, ...others } = cur.people || {}, { [o.id]: __, ...talks } = cur.talks || {};
          const next = { ...cur, people: empty ? others : { ...others, [o.id]: { dcr, pod, safety } }, talks: talk ? { ...talks, [o.id]: talk } : talks };
          return l.some((y) => y === cur) ? l.map((y) => (y === cur ? next : y)) : [next, ...l];
        } }, "Saved");
      }}>
        <p className="dim">{fmt(w.start)} to {fmt(w.end)}, from your Amazon scorecard.</p>
        <Num name="dcr" label="Packages delivered (%)" value={now.dcr} />
        <Num name="pod" label="Delivery photo taken (%)" value={now.pod} />
        <Text name="safety" label="Safety events" inputMode="numeric" value={now.safety} />
        <Text name="talk" label="If you talked, what about? (optional)" maxLength={300} value={row?.talks?.[o.id]} />
      </Sheet>;
    }
    if (o.form === "route" && az) {
      const row = o.id != null ? runOn(dispatches, D, o.id) : null; if (o.id != null && !row) return gone;
      return <Sheet key="route" title={row ? "Change route" : "Add a route"} onClose={close} onSave={(f) => {
        const name = f.get("name"), wave = f.get("wave");
        if (!name) return "Enter the route number.";
        if (dayRoutes(dispatches, D).some((y) => y !== row && y.routeName.toLowerCase() === name.toLowerCase())) return "This route is already on the list.";
        if (row) return void change({ dispatches: (l) => l.map((y) => (y.id === row.id ? { ...y, routeName: name, wave } : y)) }, "Saved");
        const n = f.num("stops"), k = f.num("packages");
        if ([n, k].some((v) => v != null && !(v >= 0 && v % 1 === 0))) return "Enter stops and packages as whole numbers, such as 180.";
        changeRuns((l) => addRoutes(l, D, [{ name, wave, stops: n, packages: k }]), `${name} added for ${low(near(D))}. Pick a driver.`);
      }}>
        <Text name="name" label="Route number" maxLength={20} value={row?.routeName} />
        <Text name="wave" label="Wave (when it leaves)" type="time" value={row ? row.wave : dayRoutes(dispatches, D).at(-1)?.wave} />
        {!row && <div className="acts"><Text name="stops" label="Stops" inputMode="numeric" /><Text name="packages" label="Packages" inputMode="numeric" /></div>}
        {row && <button type="button" onClick={() => { close(); changeRuns((l) => l.filter((y) => y.id !== row.id), `${row.routeName} removed`); }}>Remove this route</button>}
      </Sheet>;
    }
    if (o.form === "route") {
      const r = o.id != null ? routes.find((y) => eq(y.id, o.id)) : null; if (o.id != null && !r) return gone;
      return <Sheet key="route" title={r ? "Change route" : "Add a route"} onClose={close} onSave={(f) => {
        const name = f.get("name");
        if (!name) return "Enter the route name or number.";
        if (routes.some((y) => y.id !== r?.id && y.name.trim().toLowerCase() === name.toLowerCase())) return "Another route already has this name.";
        const own = { name, area: f.get("area"), driverId: person(f.get("driver"))?.id ?? "", vehicle: f.get("truck"), miles: f.get("miles") };
        if (Number.isNaN(f.num("miles"))) return "Enter the miles as a number, or leave it empty.";
        change(r ? { routes: (l) => l.map((y) => (y.id === r.id ? { ...y, ...own } : y)), ...(name !== r.name && { dispatches: (l) => l.map((y) => (y.routeName === r.name ? { ...y, routeName: name } : y)) }) }
          : { routes: (l) => [...l, { stops: "", miles: "", rate: "", stopRate: "", ratePerMile: "", driverPay: "", otherCosts: "", frequency: "Daily", notes: "", ...own, id: newId() }] }, r ? "Saved" : `${name} added`);
      }}>
        <Text name="name" label="Route name or number" maxLength={40} value={r?.name} />
        <Text name="area" label="Area (optional)" maxLength={60} value={r?.area} />
        <Num name="miles" label="Usual miles in a day (optional)" value={r?.miles} />
        {working.length > 0 && <Choice name="driver" label="Usual driver" value={[r?.driverId ?? ""]} options={[...working.map((d) => [d.id, d.name]), ["", "Nobody yet"]]} />}
        {trucks.length > 0 && <Choice name="truck" label="Usual truck" value={[r?.vehicle || ""]} options={[...trucks.map((t) => [t.name, t.name]), ["", "None yet"]]} />}
        {r && <button type="button" onClick={() => { close(); change({ routes: (l) => l.filter((y) => y.id !== r.id) }, `${r.name} removed. Its past days are kept.`); }}>Remove this route</button>}
      </Sheet>;
    }
    if (o.form === "rates") return <Sheet title={`Your ${WHO} rates`} onClose={close} onSave={(f) => {
      const next = Object.fromEntries(rateList.map(([k]) => [k, f.rate(k) ?? 0]));
      if (Object.values(next).some(Number.isNaN)) return "Enter each rate as a number, such as 2.35. Leave it empty if you don’t have one.";
      if (!Object.values(next).some((n) => n > 0)) return "Enter at least one rate.";
      setSettings((s) => ({ ...s, [kind.rates]: { ...next, ...(!us && { startsOn: Number(f.get("starts")) }) } })); say("Rates saved");
    }}>
      <p className="dim">Copy these from your {paper}. {us ? "Months" : "Weeks"} where you already entered the deposit keep the rates they had.</p>
      {rateList.map(([k, label]) => <Num key={k} name={k} label={label} value={rates[k] || ""} />)}
      {!us && <label className="f">{WHO} pay week starts on<select name="starts" defaultValue={rates.startsOn}>{FULL.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></label>}
    </Sheet>;
    if (o.form === "totals") {
      const { w, work, entry } = week(o.back), id = entry ? entry.id : idOf(w);
      const save = (typed) => {
        const used = entry?.rates || rates, sum = { ...(typed || weekWork(dispatches, w)), extras: work.extras }, paid = entry && entry.amountDeposited !== "";
        const expected = expectedPay(used, sum, entry?.stopBonuses).total;
        const row = { stopBonuses: "", amountDeposited: "", depositDate: "", notes: "", weekEnding: w.end, ...entry, id, typed, stops: sum.stops, packages: sum.packs, ratePerStop: used.stop || "", fuelSurcharge: Math.round(sum.stops * (used.fuel || 0) * 100) / 100, expectedTotal: expected / 100, variance: paid ? (cents(entry.amountDeposited) - expected) / 100 : 0 };
        change({ settlementLog: (l) => [...(typed || paid ? [row] : []), ...l.filter((y) => y.id !== id)] }, "Saved");
      };
      return <Sheet title={`Totals for the ${PER}`} onClose={close} onSave={(f) => {
        const [runs, stops, packs, miles] = ["runs", "stops", "packs", "miles"].map((k) => f.num(k) ?? 0);
        if ([runs, stops, packs, miles].some((n) => !(n >= 0 && n % 1 === 0))) return "Enter whole numbers, such as 3200.";
        save({ runs, stops, packs, miles });
      }}>
        <p className="dim">{fmt(w.start)} to {fmt(w.end)}. {us ? "Use this if you don’t save each trip" : "Use this if you don’t enter stops for each route"}, or to try out numbers.</p>
        {rates.day > 0 && <Text name="runs" label={us ? "Trips run" : "Routes run, counting each day (5 routes for 6 days is 30)"} inputMode="numeric" value={work.runs || ""} />}
        <Text name="stops" label="Stops" inputMode="numeric" value={work.stops || ""} />
        {!us && <Text name="packs" label="Packages" inputMode="numeric" value={work.packs || ""} />}
        <Text name="miles" label="Miles" inputMode="numeric" value={work.miles || ""} />
        {entry?.typed && <button type="button" onClick={() => { close(); save(null); }}>Use my {UNIT}s instead</button>}
      </Sheet>;
    }
    if (o.form === "deposit") {
      const { w, work, entry, old, total } = week(o.back), id = entry ? entry.id : idOf(w);
      const linked = revenue.find((y) => y.source === "settlement" && y.sourceId === id);
      const typed = !linked && revenue.some((y) => y.date >= w.start && y.date <= addDays(w.end, 14) && (y.description || "").toLowerCase().includes(WHO.toLowerCase()));
      return <Sheet title={`What did ${WHO} pay?`} onClose={close} onSave={(f) => {
        const n = f.num("amount"), extra = old ? null : f.num("extra"), date = f.get("date");
        if (n == null || !(n >= 0)) return "Enter the deposit, such as 12600.";
        if (Number.isNaN(extra)) return "Enter the other pay as a number, or leave it empty.";
        if (!date) return "Pick the day it arrived.";
        const used = entry?.rates || rates, expected = old ? total : expectedPay(used, work, extra || 0).total;
        const row = { notes: "", ...entry, id, weekEnding: entry?.weekEnding || w.end, amountDeposited: n, depositDate: date, expectedTotal: expected / 100, variance: (cents(n) - expected) / 100,
          ...(!old && { stops: work.stops, packages: work.packs, miles: work.miles, ratePerStop: used.stop || "", fuelSurcharge: Math.round(work.stops * (used.fuel || 0) * 100) / 100, stopBonuses: extra ?? "", rates: used }) };
        const money = { vehicle: "", ...linked, id: linked ? linked.id : newId(), date, amount: n, description: linked?.description || `${WHO} pay, ${fmt(w.start)} to ${fmt(w.end)}`, source: "settlement", sourceId: id };
        const add = linked || f.get("log") === "1";
        change({ settlementLog: (l) => (entry ? l.map((y) => (y.id === id ? row : y)) : [row, ...l.filter((y) => y.id !== id)]), ...(add && { revenue: (l) => (linked ? l.map((y) => (y.id === money.id ? money : y)) : [money, ...l]) }) }, add ? "Saved, and it is in Money" : "Saved");
      }}>
        <Num name="amount" label={`Deposit for ${fmt(w.start)} to ${fmt(w.end)}`} value={entry?.amountDeposited} />
        <Text name="date" label="Day it arrived" type="date" value={entry?.depositDate || today} />
        {!old && <Num name="extra" label={`Other pay you expected, such as ${us ? "waiting pay" : az ? "bonuses" : "large packages"} (optional)`} value={entry?.stopBonuses} />}
        {!linked && <Choice name="log" label={typed ? `You already have ${WHO} money in around these days. Add this one too?` : "Add it to Money in?"} value={[typed ? "0" : "1"]} options={[["1", "Yes"], ["0", "No"]]} />}
      </Sheet>;
    }
    return null;
  };

  return { Today: us ? trips.Today : Today, Late: us && trips.Late, Week, Check, Score, MoneyCard, attention, form };
}
