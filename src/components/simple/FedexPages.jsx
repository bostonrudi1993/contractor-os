import { daysUntil, parseDay } from "../../dates.js";
import { addDays, cents, money as fromCents, perStopText } from "../../paySheet.js";
import { RATES, FEDEX_WEEK_START, canWork, expectedPay, fillUsual, freeOn, isOut, payWeek, runOn, setRoute, weekWork, worksOn } from "../../routeDay.js";
import { Choice, Num, Sheet, Text } from "./ui.jsx";

// What is different for FedEx Ground: Today is a list of routes, People has a week view, and
// there is a page that checks what FedEx paid. SimplePages.jsx does everything else and passes
// its shared pieces in as x.

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const num = (n) => n.toLocaleString("en-US");
const s_ = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

export default function fedexPages(x) {
  const { p, D, today, drivers, working, trucks, eq, names, near, fmt, go, locked, open, setOpen, close, say, change, changeRuns, doneText, newId, dayBar, Attention, Locked, addTruck, paidOnStops } = x;
  const { routes, dispatches, scheduleData, calloutLog, settlementLog, revenue, settings, setSettings } = p;
  const days = { scheduleData, calloutLog };
  const person = (id) => drivers.find((d) => eq(d.id, id));
  const rates = settings.fedexRates || {};
  const hasRates = RATES.some(([k]) => rates[k] > 0);
  const entryFor = (w) => settlementLog.find((e) => e.weekEnding >= w.start && e.weekEnding <= w.end);

  const Today = () => {
    const board = routes.map((r) => ({ r, run: runOn(dispatches, D, r.name) }));
    const on = board.filter((b) => b.run), need = board.filter((b) => !b.run);
    const free = freeOn(drivers, D, dispatches, days), out = drivers.filter((d) => isOut(calloutLog, d.id, D));
    const loose = dispatches.filter((d) => d.date === D && d.status !== "cancelled" && !on.some((b) => b.run === d));
    const later = daysUntil(D) > 0;
    const fill = (list) => fillUsual(list, D, routes, drivers, days);
    const canFill = need.length > 0 && fill(dispatches).length > dispatches.length;
    const sum = (k) => on.reduce((n, b) => n + (parseInt(b.run[k]) || 0), 0);
    const setStatus = (r, run, status) => {
      if (status === "completed" && !(parseInt(run.stops) > 0)) return setOpen({ form: "run", route: r.id, finish: true });
      changeRuns((l) => setRoute(l, D, r.name, person(run.driverId) || { id: run.driverId, name: run.driverName }, { status }), doneText(r.name, [run], status));
    };
    return (
      <>
        {dayBar()}
        <div className="two">
          <section className="stack">
            {locked("dispatch") ? <Locked what="Daily routes" id="dispatch" /> : !routes.length || !working.length ? (
              <div className="card"><strong>Set up your board</strong><p className="dim">Add your routes and people once. Then each day you only change what is different.</p>
                <div className="acts"><button className={routes.length ? "" : "main"} onClick={() => setOpen({ form: "route" })}>Add a route</button><button className={routes.length ? "main" : ""} onClick={() => setOpen({ form: "person" })}>Add a person</button></div>
                {!trucks.length && <button onClick={addTruck}>Add a truck</button>}</div>
            ) : <p className="dim">{on.length ? `${s_(on.length, "route")}, ${s_(sum("stops"), "stop")}, ${s_(sum("packages"), "package")}` : `No drivers are set for ${near(D).replace(/^(Today|Tomorrow|Yesterday)$/, (m) => m.toLowerCase())} yet.`}</p>}
            {!locked("dispatch") && <>
              {on.length > 0 && need.length > 0 && <p className="bad">{s_(need.length, "route")} {need.length === 1 ? "needs" : "need"} a driver. {free.length ? `Free: ${names(free.map((d) => d.name))}` : "Nobody is free."}</p>}
              {canFill && <button className="main" onClick={() => changeRuns(fill, "Usual drivers filled in")}>Fill in the usual drivers</button>}
              <div className="grid board">{board.map(({ r, run }) => (
                <article className="card" key={r.id}>
                  <div className="row"><div><h3>{r.name}</h3>{r.area && <p className="dim">{r.area}</p>}</div>{run && !later && <button aria-label={`${r.name}, ${run.stops || 0} stops, change`} onClick={() => setOpen({ form: "run", route: r.id })}>{parseInt(run.stops) > 0 ? s_(parseInt(run.stops), "stop") : "Add stops"}</button>}</div>
                  <button className="crew" onClick={() => setOpen({ form: "run", route: r.id })}>{run ? person(run.driverId)?.name || run.driverName : <span className={on.length ? "bad" : "dim"}>{on.length ? "Needs a driver" : "Tap to pick a driver"}</span>}
                    {run && <span className="dim" style={{ display: "block" }}>{[run.vehicleName || "No truck picked", parseInt(run.packages) > 0 && s_(parseInt(run.packages), "package")].filter(Boolean).join(", ")}</span>}</button>
                  {run && !later && <div className="seg">{[["assigned", "Not out"], ["in_progress", "Out"], ["completed", "Done"]].map(([k, label]) => <button key={k} className={k} aria-pressed={run.status === k} onClick={() => run.status !== k && setStatus(r, run, k)}>{label}</button>)}</div>}
                  {run?.status === "issue" && <p className="bad">A problem was reported on this route</p>}
                </article>
              ))}</div>
              {out.length > 0 && <p className="dim">Called out: {names(out.map((d) => d.name))}</p>}
              {on.length > 0 && !need.length && free.length > 0 && <p className="dim">Free: {names(free.map((d) => d.name))}</p>}
              {loose.length > 0 && <><h2>Other runs</h2><ul className="li">{loose.map((d) => <li key={d.id}><button onClick={() => go("dispatch")}><span>{d.driverName}</span><span className="r dim">{d.routeName || d.vehicleName || "No route"}</span></button></li>)}</ul></>}
              {routes.length > 0 && working.length > 0 && <><div><button onClick={() => setOpen({ form: "route" })}>Add a route</button></div><p className="dim">When a route is marked done, the driver’s day or stops go on the weekly pay sheet.</p></>}
            </>}
          </section>
          <Attention />
        </div>
      </>
    );
  };

  const attention = () => {
    const w = payWeek(today, rates.startsOn, 1);
    return !locked("check") && hasRates && weekWork(dispatches, w).runs > 0 && !(entryFor(w)?.amountDeposited > 0)
      ? [{ n: 3, label: "Check last week’s FedEx pay", text: "Not checked", tone: "warn", to: ["check", "1"] }] : [];
  };

  // ── People, week view ──
  const Week = () => {
    const list = Array.from({ length: 7 }, (_, i) => addDays(today, i)), here = working.filter((d) => d.job !== "Helper");
    const toggle = (d, day) => change({ scheduleData: (s) => ({ ...s, availability: { ...s.availability, [d.id]: { ...s.availability?.[d.id], [day]: worksOn(s, d.id, day) ? "Unavailable" : "Available" } } }) });
    return (
      <>
        <p className="dim">Tap a day to switch someone between working and off. It repeats every week.{routes.length > 0 && ` You have ${s_(routes.length, "route")}. Days in red are short of drivers.`}</p>
        <div className="card"><strong>Drivers working</strong><div className="week">{list.map((date) => { const n = here.filter((d) => canWork(d, date, days)).length; return <div key={date} className={n > 0 && n < routes.length ? "bad" : ""}>{DAYS[parseDay(date).getDay()]}<b>{n}</b></div>; })}</div></div>
        <div className="grid">{here.map((d) => (
          <div className="card" key={d.id}><strong>{d.name}</strong><div className="week">{list.map((date) => {
            const day = parseDay(date).getDay();
            return <button key={date} aria-pressed={worksOn(scheduleData, d.id, day)} aria-label={`${d.name}, ${FULL[day]}`} onClick={() => toggle(d, day)}>{DAYS[day]}{isOut(calloutLog, d.id, date) && <small>Out</small>}</button>;
          })}</div></div>
        ))}</div>
      </>
    );
  };

  // ── FedEx pay check ──
  const week = (back) => {
    const w = payWeek(today, rates.startsOn, back), entry = entryFor(w);
    const work = entry?.typed ? { empty: 0, ...entry.typed } : weekWork(dispatches, w); // totals typed for the week win over the routes
    const old = entry && !entry.rates && !entry.typed; // typed on the older Settlement page
    const used = entry?.rates || rates;
    return { w, work, entry, old, ...(old ? { lines: [], total: cents(entry.expectedTotal) } : expectedPay(used, work, entry?.stopBonuses)) };
  };
  const Check = () => {
    const back = Math.max(0, parseInt(p.subScreen) || 0), { w, work, entry, old, lines, total } = week(back);
    const paid = entry && entry.amountDeposited !== "" ? cents(entry.amountDeposited) : null, gap = paid == null ? 0 : paid - total;
    return (
      <>
        <div><button onClick={() => go("money")}>‹ Money</button></div>
        <div className="day"><button aria-label="Week before" onClick={() => go("check", String(back + 1))}>‹</button><h1>{["This week", "Last week"][back] || `${fmt(w.start)} to ${fmt(w.end)}`}</h1><button aria-label="Week after" disabled={!back} onClick={() => go("check", String(back - 1))}>›</button></div>
        <p className="dim">{fmt(w.start)} to {fmt(w.end)}. {entry?.typed ? "Totals you typed: " : `${s_(work.runs, "finished route")}, `}{s_(work.stops, "stop")}, {s_(work.packs, "package")}, {s_(work.miles, "mile")}.</p>
        {work.empty > 0 && <p className="warn">{s_(work.empty, "finished route")} {work.empty === 1 ? "has" : "have"} no stops entered, so this may be too low.</p>}
        {!hasRates && !entry ? <div className="card"><strong>Add your contract rates first</strong><p className="dim">What FedEx pays you each week, and for each route, stop, package or mile. They are in your FedEx agreement.</p><button className="main" onClick={() => setOpen({ form: "rates" })}>Add the rates</button></div> : (
          <div className="two">
            <section className="stack">
              <div className="card"><h2>FedEx should pay</h2>
                <div className="kv">{old && <><span>From the older Settlement page</span><span>{fromCents(total)}</span></>}{lines.map((l) => [<span key={l.k}>{l.label}{l.times != null && l.k !== "fixed" && ` (${num(l.times)} × ${perStopText(l.rate)})`}</span>, <span key={`${l.k}$`}>{fromCents(l.pay)}</span>])}<strong>Total</strong><strong>{fromCents(total)}</strong></div></div>
              <div className="wrap"><button onClick={() => setOpen({ form: "rates" })}>Change the rates</button>{!old && <button onClick={() => setOpen({ form: "totals", back })}>{entry?.typed ? "Change the totals" : "Type the week’s totals"}</button>}</div>
              {!old && <p className="dim">{entry?.typed ? "This week uses the totals you typed, not your routes." : "Stops, packages and miles come from routes marked done. You can also type the totals for the week."}</p>}
            </section>
            <section className="stack"><div className="card"><h2>FedEx paid</h2>
              {paid == null ? <p className="dim">{back ? "Enter the deposit to see if it matches." : "When the deposit arrives, enter it here to see if it matches."}</p> : <><div className="num huge">{fromCents(paid)}</div>
                <p className={gap < -100 ? "bad" : "ok"}>{gap < -100 ? `${fromCents(-gap)} less than expected. Compare it with your FedEx statement.` : gap > 100 ? `${fromCents(gap)} more than expected` : "It matches"}</p></>}
              <button className={paid == null ? "main" : ""} onClick={() => setOpen({ form: "deposit", back })}>{paid == null ? "Enter what they paid" : "Change it"}</button>
            </div></section>
          </div>
        )}
      </>
    );
  };
  const MoneyCard = () => {
    if (locked("check")) return null;
    const { total } = week(0);
    return <div className="card"><div className="row"><span><strong>FedEx pay this week</strong><span className="dim">{hasRates ? "So far, from finished routes" : "Add your contract rates to see it"}</span></span>{hasRates && <span className="num">{fromCents(total)}</span>}</div><button onClick={() => go("check")}>{hasRates ? "Check it against what they paid" : "Set it up"}</button></div>;
  };

  // ── Panels. Returns nothing for the panels every type shares. ──
  const form = () => {
    const o = open, gone = <Sheet title="This was removed" onClose={close}><p>Someone deleted this while you had it open.</p></Sheet>;
    if (o.form === "run") {
      const r = routes.find((y) => eq(y.id, o.route)); if (!r) return gone;
      const run = runOn(dispatches, D, r.name), later = daysUntil(D) > 0;
      const where = (d) => dispatches.find((y) => y.date === D && y.status !== "cancelled" && y !== run && eq(y.driverId, d.id));
      const text = (d) => { const y = where(d); return isOut(calloutLog, d.id, D) ? "Called out" : y ? `${y.status === "completed" ? "Finished" : "On"} ${y.routeName || y.vehicleName || "a run"}` : !canWork(d, D, days) ? "Off this day" : eq(d.id, r.driverId) ? "Usual driver" : "Free"; };
      const rank = (d) => (run && eq(run.driverId, d.id) ? 0 : { "Usual driver": 1, Free: 2 }[text(d)] || (text(d) === "Called out" ? 5 : text(d) === "Off this day" ? 4 : 3));
      const list = drivers.filter((d) => d.status === "active" || (run && eq(run.driverId, d.id))).sort((a, b) => rank(a) - rank(b));
      const truckList = [...new Set([...trucks.map((t) => t.name), run?.vehicleName].filter(Boolean))];
      const who = run && (person(run.driverId)?.name || run.driverName);
      return <Sheet key={`run${r.id}`} title={o.finish ? `${r.name} is done` : r.name} save={o.finish ? "Mark done" : "Save"} onClose={close} onSave={(f) => {
        const d = o.finish ? person(run.driverId) || { id: run.driverId, name: run.driverName } : person(f.get("driver")) || (run && eq(f.get("driver"), run.driverId) ? { id: run.driverId, name: run.driverName } : null);
        const n = later ? null : f.num("stops"), k = later ? null : f.num("packages"), mi = later ? null : f.num("miles");
        if ([n, k, mi].some((v) => v != null && !(v >= 0 && v % 1 === 0))) return "Enter stops, packages and miles as whole numbers, such as 120.";
        if (!d) { if (run) changeRuns((l) => setRoute(l, D, r.name, null), `${who} is off ${r.name}`); else if (n || k) return "Pick a driver."; return; }
        const details = { ...(!o.finish && { vehicleName: f.get("truck") || "" }), ...(!later && { stops: n ?? "", packages: k ?? "", miles: mi ?? "" }), ...(o.finish && { status: "completed" }) };
        const status = details.status || run?.status;
        const learn = !r.driverId && !o.finish; // the first driver picked becomes the usual one
        changeRuns((l) => setRoute(l, D, r.name, d, details), o.finish ? doneText(r.name, [{ driverId: d.id, stops: n }], status) : run && eq(run.driverId, d.id) ? "Saved" : `${d.name} is on ${r.name}`,
          { only: o.finish || !run || !eq(run.driverId, d.id) ? undefined : paidOnStops, also: learn ? { routes: (l) => l.map((y) => (y.id === r.id ? { ...y, driverId: d.id, vehicle: y.vehicle || details.vehicleName } : y)) } : undefined });
      }}>
        {o.finish && <p className="dim">{who}, {near(D).replace(/^(Today|Yesterday)$/, (m) => m.toLowerCase())}. The stops fill in the FedEx pay check{paidOnStops(person(run?.driverId)) ? " and this driver’s pay" : ""}.</p>}
        {!later && <div className="acts"><Text name="stops" label="Stops" inputMode="numeric" value={run?.stops} /><Text name="packages" label="Packages" inputMode="numeric" value={run?.packages} /><Text name="miles" label="Miles" inputMode="numeric" value={run?.miles || r.miles} /></div>}
        {!o.finish && <>
          <Choice name="driver" label="Driver" value={[run ? run.driverId : ""]} options={[...list.map((d) => [d.id, d.name, text(d)]), ["", "Nobody yet"]]} />
          {truckList.length > 0 && <Choice name="truck" label="Truck" value={[run ? run.vehicleName : r.vehicle]} options={truckList.map((t) => [t, t])} />}
          {run && run.status !== "completed" && <button type="button" onClick={() => {
            close();
            const row = { id: `out-${D}-${run.driverId}`, date: D, driverId: run.driverId, driverName: who };
            changeRuns((l) => l.filter((y) => !(y.date === D && eq(y.driverId, run.driverId) && y.status !== "completed")), `${who} is marked as called out. Pick someone free.`, { also: { calloutLog: (l) => [row, ...l.filter((y) => y.id !== row.id)] } });
          }}>{who} called out</button>}
          <button type="button" onClick={() => setOpen({ form: "route", id: r.id })}>Change this route</button>
        </>}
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
    if (o.form === "rates") return <Sheet title="Your FedEx rates" onClose={close} onSave={(f) => {
      const next = Object.fromEntries(RATES.map(([k]) => [k, f.rate(k) ?? 0]));
      if (Object.values(next).some(Number.isNaN)) return "Enter each rate as a number, such as 2.35. Leave it empty if you don’t have one.";
      if (!Object.values(next).some((n) => n > 0)) return "Enter at least one rate.";
      setSettings((s) => ({ ...s, fedexRates: { ...next, startsOn: Number(f.get("starts")) } })); say("Rates saved");
    }}>
      <p className="dim">Copy these from your FedEx agreement. Weeks where you already entered the deposit keep the rates they had.</p>
      {RATES.map(([k, label]) => <Num key={k} name={k} label={label} value={rates[k] || ""} />)}
      <label className="f">FedEx pay week starts on<select name="starts" defaultValue={rates.startsOn ?? FEDEX_WEEK_START}>{FULL.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></label>
    </Sheet>;
    if (o.form === "totals") {
      const { w, work, entry } = week(o.back), id = entry ? entry.id : `week-${w.start}`;
      const put = (typed) => {
        const used = entry?.rates || rates, sum = typed || weekWork(dispatches, w), paid = entry && entry.amountDeposited !== "";
        const expected = expectedPay(used, sum, entry?.stopBonuses).total;
        const row = { stopBonuses: "", amountDeposited: "", depositDate: "", notes: "", weekEnding: w.end, ...entry, id, typed, stops: sum.stops, packages: sum.packs, ratePerStop: used.stop || "", fuelSurcharge: Math.round(sum.stops * (used.fuel || 0) * 100) / 100, expectedTotal: expected / 100, variance: paid ? (cents(entry.amountDeposited) - expected) / 100 : 0 };
        change({ settlementLog: (l) => [...(typed || paid ? [row] : []), ...l.filter((y) => y.id !== id)] }, "Saved");
      };
      return <Sheet title="Totals for the week" onClose={close} onSave={(f) => {
        const [runs, stops, packs, miles] = ["runs", "stops", "packs", "miles"].map((k) => f.num(k) ?? 0);
        if ([runs, stops, packs, miles].some((n) => !(n >= 0 && n % 1 === 0))) return "Enter whole numbers, such as 3200.";
        put({ runs, stops, packs, miles });
      }}>
        <p className="dim">{fmt(w.start)} to {fmt(w.end)}. Use this if you don’t enter stops for each route, or to try out numbers.</p>
        {rates.day > 0 && <Text name="runs" label="Routes run, counting each day (5 routes for 6 days is 30)" inputMode="numeric" value={work.runs || ""} />}
        <Text name="stops" label="Stops" inputMode="numeric" value={work.stops || ""} />
        <Text name="packs" label="Packages" inputMode="numeric" value={work.packs || ""} />
        <Text name="miles" label="Miles" inputMode="numeric" value={work.miles || ""} />
        {entry?.typed && <button type="button" onClick={() => { close(); put(null); }}>Use my routes instead</button>}
      </Sheet>;
    }
    if (o.form === "deposit") {
      const { w, work, entry, old, total } = week(o.back), id = entry ? entry.id : `week-${w.start}`;
      const linked = revenue.find((y) => y.source === "settlement" && y.sourceId === id);
      const typed = !linked && revenue.some((y) => y.date >= w.start && y.date <= addDays(w.end, 14) && /fedex/i.test(y.description || ""));
      return <Sheet title="What did FedEx pay?" onClose={close} onSave={(f) => {
        const n = f.num("amount"), extra = old ? null : f.num("extra"), date = f.get("date");
        if (n == null || !(n >= 0)) return "Enter the deposit, such as 12600.";
        if (Number.isNaN(extra)) return "Enter the other pay as a number, or leave it empty.";
        if (!date) return "Pick the day it arrived.";
        const used = entry?.rates || rates, expected = old ? total : expectedPay(used, work, extra || 0).total;
        const row = { notes: "", ...entry, id, weekEnding: entry?.weekEnding || w.end, amountDeposited: n, depositDate: date, expectedTotal: expected / 100, variance: (cents(n) - expected) / 100,
          ...(!old && { stops: work.stops, packages: work.packs, miles: work.miles, ratePerStop: used.stop || "", fuelSurcharge: Math.round(work.stops * (used.fuel || 0) * 100) / 100, stopBonuses: extra ?? "", rates: used }) };
        const money = { vehicle: "", ...linked, id: linked ? linked.id : newId(), date, amount: n, description: linked?.description || `FedEx pay, ${fmt(w.start)} to ${fmt(w.end)}`, source: "settlement", sourceId: id };
        const add = linked || f.get("log") === "1";
        change({ settlementLog: (l) => (entry ? l.map((y) => (y.id === id ? row : y)) : [row, ...l.filter((y) => y.id !== id)]), ...(add && { revenue: (l) => (linked ? l.map((y) => (y.id === money.id ? money : y)) : [money, ...l]) }) }, add ? "Saved, and it is in Money" : "Saved");
      }}>
        <Num name="amount" label={`Deposit for ${fmt(w.start)} to ${fmt(w.end)}`} value={entry?.amountDeposited} />
        <Text name="date" label="Day it arrived" type="date" value={entry?.depositDate || today} />
        {!old && <Num name="extra" label="Other pay you expected, such as large packages (optional)" value={entry?.stopBonuses} />}
        {!linked && <Choice name="log" label={typed ? "You already have FedEx money in around these days. Add this one too?" : "Add it to Money in?"} value={[typed ? "0" : "1"]} options={[["1", "Yes"], ["0", "No"]]} />}
      </Sheet>;
    }
    return null;
  };

  return { Today, Week, Check, MoneyCard, attention, form };
}
