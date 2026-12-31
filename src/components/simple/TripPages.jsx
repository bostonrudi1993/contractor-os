import { daysUntil } from "../../dates.js";
import { addDays, money as fromCents, cents } from "../../paySheet.js";
import { canWork, drives, freeOn, isOut, runOn } from "../../routeDay.js";
import { LATE_AFTER, addExtra, between, extrasIn, fillTrips, isExtra, isLate, lateBy, lateText, lateTrips, onTime, setTrip, tripCallOut, tripsOn } from "../../tripDay.js";
import { Choice, Num, Sheet, Text } from "./ui.jsx";
import { Fleet, Hero } from "./Dash.jsx";

// What only USPS mail contractors have: Today is a list of timed trips, and there is a page for late trips.
// RoutePages.jsx does the week view and the pay check, and passes its shared pieces in as x.

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WHY = [["usps", "USPS"], ["us", "Us"], ["road", "Weather or traffic"]];
const whole = (n) => n == null || (n >= 0 && n % 1 === 0);

export default function tripPages(x) {
  const { p, D, today, drivers, working, trucks, eq, names, near, go, locked, setOpen, close, change, changeRuns, doneText, newId, Top, Numbers, truckKind, Setup, Attention, Locked, Photo, shrink, days, person, clock, low, s_, paidOnStops } = x;
  const { routes, dispatches, calloutLog } = p;
  const byId = (id) => dispatches.find((d) => d.id === id);
  const later = daysUntil(D) > 0;
  const place = (t) => [t.origin, t.destination].filter(Boolean).join(" to ");
  const edit = (id, own) => (l) => l.map((d) => (d.id === id ? { ...d, ...own } : d));

  const Today = () => {
    const list = tripsOn(dispatches, D, routes), need = list.filter((t) => !t.run?.driverId), on = list.length - need.length;
    const free = freeOn(drivers, D, dispatches, days), out = drivers.filter((d) => isOut(calloutLog, d.id, D));
    const loose = dispatches.filter((d) => d.date === D && d.status !== "cancelled" && !d.routeName);
    const fill = (l) => fillTrips(l, D, routes, drivers, days), canFill = need.length > 0 && fill(dispatches).filter((d) => d.date === D && d.driverId).length > dispatches.filter((d) => d.date === D && d.driverId).length;
    const late = list.filter((t) => t.run && isLate(t.run)).length, miles = list.reduce((n, t) => n + (parseInt(t.miles) || 0), 0);
    const arrived = list.filter((t) => t.run?.arrived).length, busy = on > 0 && !locked("dispatch"), month = onTime(dispatches, addDays(today, -30));
    return (
      <>
        {Top({ value: `${arrived} of ${list.length}`, label: "Trips arrived" })}
        {Setup()}
        {busy && <Fleet title="Trips" kind={truckKind} words={["Not left", "On the way", "Arrived"]} items={list.map((t) => {
          const state = !t.run?.driverId ? -1 : t.run.arrived ? 2 : t.run.left ? 1 : 0;
          return { id: t.name, name: t.name, state, note: state < 0 ? "Needs a driver" : isLate(t.run) ? `${lateText(lateBy(t.run))} late` : ["Not left", "On the way", "Arrived"][state] };
        })} />}
        {Numbers(busy && { label: "Trips arrived", value: `${arrived} of ${list.length}`, part: arrived / list.length }, !locked("late") && month.all > 0 && { label: "Late trips", value: month.late, note: "In the last 30 days", onClick: () => go("late") })}
        <div className={`two ${busy ? "dash" : ""}`}>
          <section className="stack">
            {locked("dispatch") ? <Locked what="Daily trips" id="dispatch" /> : routes.length > 0 && working.length > 0 && <p className="dim">{list.length ? `${s_(list.length, "trip")}, ${s_(miles, "mile")}, ${late} late` : `No trips run ${low(near(D))}.`}</p>}
            {!locked("dispatch") && <>
              {on > 0 && need.length > 0 && <p className="bad">{s_(need.length, "trip")} {need.length === 1 ? "needs" : "need"} a driver. {free.length ? `Free: ${names(free.map((d) => d.name))}` : "Everyone has a trip already."}</p>}
              {canFill && <button className="main" onClick={() => changeRuns(fill, "Usual drivers filled in")}>Fill in the usual drivers</button>}
              <div className="grid board">{list.map((t) => Trip(t, on > 0))}</div>
              {out.length > 0 && <p className="dim">Called out: {names(out.map((d) => d.name))}</p>}
              {loose.length > 0 && <><h2>Other runs</h2><ul className="li">{loose.map((d) => <li key={d.id}><button onClick={() => go("dispatch")}><span>{d.driverName}</span><span className="r dim">{d.vehicleName || "No trip"}</span></button></li>)}</ul></>}
              {routes.length > 0 && <><div className="wrap"><button onClick={() => setOpen({ form: "extra" })}>Add an extra trip</button><button onClick={() => setOpen({ form: "usual" })}>Add a usual trip</button></div><p className="dim">When a trip arrives, the driver’s day goes on the weekly pay sheet.</p></>}
            </>}
          </section>
          <Attention />
        </div>
      </>
    );
  };

  const Trip = (t, busy) => {
    const run = t.run, late = run ? lateBy(run) : 0, isIt = run && isLate(run), who = run?.driverId && (person(run.driverId)?.name || run.driverName);
    return (
      <article className="card" key={t.name} id={`run-${t.name}`}>
        <div className="row"><h3>{t.name}{run && isExtra(run) && `, ${fromCents(cents(run.extra))}`}</h3><span className={isIt ? "bad" : run?.arrived ? "ok" : "dim"}>{isIt ? `${lateText(late)} late` : run?.arrived ? "On time" : run?.left ? "On the road" : later ? "" : "Not left yet"}</span></div>
        {place(t) && <p>{place(t)}</p>}
        {(t.leaves || t.arrives) && <div className="kv"><span>Leaves {t.leaves ? clock(t.leaves) : "any time"}</span><span className="dim">{run?.left ? `left ${clock(run.left)}` : ""}</span><span>Arrives {t.arrives ? clock(t.arrives) : "any time"}</span><span className="dim">{run?.arrived ? `arrived ${clock(run.arrived)}` : ""}</span></div>}
        <button className="crew" onClick={() => setOpen({ form: "trip", name: t.name })}>{who || <span className={busy ? "bad" : "dim"}>{busy ? "Needs a driver" : "Tap to pick a driver"}</span>}<span className="dim" style={{ display: "block" }}>{[run?.vehicleName || "No truck picked", parseInt(t.miles) > 0 && s_(parseInt(t.miles), "mile")].filter(Boolean).join(", ")}</span></button>
        {who && !run.arrived && !later && <button className="main" onClick={() => setOpen({ form: "time", id: run.id })}>{run.left ? "It arrived" : "It left"}</button>}
        {isIt && run.arrived && (run.why ? <p className={run.why === "usps" && !run.slip ? "bad" : "dim"}>{{ usps: `USPS caused it. ${run.slip ? "Late slip saved." : "No late slip yet."}`, us: "Our delay.", road: "Weather or traffic." }[run.why]}</p> : <button onClick={() => setOpen({ form: "late", id: run.id })}>Why was it late?</button>)}
        {isIt && run.why === "usps" && !run.slip && <button onClick={() => setOpen({ form: "paper", id: run.id, k: "slip" })}>Add the late slip</button>}
        {run && isExtra(run) && run.arrived && !run.paper && <button onClick={() => setOpen({ form: "paper", id: run.id, k: "paper" })}>Add the extra trip paper</button>}
        {run?.status === "issue" && <p className="bad">A problem was reported on this trip</p>}
      </article>
    );
  };

  // ── What still has to be done about past trips ──
  const attention = () => {
    if (locked("late")) return [];
    const list = [], when = (d) => low(near(d.date)), item = (d, n, label, text, tone) => list.push({ n, label: `${label}, ${when(d)}`, text, tone, to: ["late"] });
    lateTrips(dispatches).forEach((d) => {
      const recent = daysUntil(d.date) >= -14;
      if (!d.why && recent) item(d, -1, `${d.routeName} was late`, "Add why", "warn");
      if (d.why === "usps" && !d.slip && recent) item(d, -2, `Late slip for ${d.routeName}`, "Missing", "bad");
      if (d.askBy && !d.reply) item(d, daysUntil(d.askBy), `Answer USPS about ${d.routeName}`, daysUntil(d.askBy) < 0 ? "Overdue" : `By ${x.fmt(d.askBy)}`, daysUntil(d.askBy) < 0 ? "bad" : "warn");
    });
    extrasIn(dispatches, { start: addDays(today, -45), end: today }).filter((d) => !d.paper).forEach((d) => list.push({ n: 0, label: `Paper for ${low(d.routeName)}, ${when(d)}`, text: "Missing", tone: "bad", to: ["check"] }));
    return list;
  };

  const Late = () => {
    const list = lateTrips(dispatches).slice(0, 100), n = onTime(dispatches, addDays(today, -30));
    const state = (d) => (!d.why ? ["Add why", "warn"] : d.askBy && !d.reply ? [`Answer by ${x.fmt(d.askBy)}`, daysUntil(d.askBy) < 0 ? "bad" : "warn"] : d.why === "usps" && !d.slip ? ["Slip missing", "bad"] : d.reply ? ["Answered", "ok"] : d.slip ? ["Slip saved", "ok"] : ["", "dim"]);
    return (
      <>
        <Hero back={<div><button onClick={() => go("more")}>‹ More</button></div>} title="Late trips" big={n.percent == null ? null : `${n.percent}%`} sub={n.all ? `On time in the last 30 days. ${s_(n.all, "trip")}, ${n.late} late.` : "This fills in as you save when trips arrive."} />
        <ul className="li">{list.length ? list.map((d) => { const [text, tone] = state(d); return <li key={d.id}><button onClick={() => setOpen({ form: "late", id: d.id })}><span><strong>{d.routeName}, {lateText(lateBy(d))} late</strong><span className="dim">{near(d.date)}, {{ usps: "USPS caused it", us: "our delay", road: "weather or traffic" }[d.why] || "no reason yet"}</span></span><span className={`r ${tone}`}>{text}</span></button></li>; }) : <li><div className="in dim">No late trips</div></li>}</ul>
        <p className="dim">A trip counts as late when it arrives more than {LATE_AFTER} minutes after its planned time.</p>
      </>
    );
  };

  // ── Panels ──
  const form = (o) => {
    const gone = <Sheet title="This was removed" onClose={close}><p>Someone deleted this while you had it open.</p></Sheet>;
    if (o.form === "time") {
      const run = byId(o.id); if (!run) return gone;
      const k = run.left ? "arrived" : "left", planned = run.left ? run.arrives : run.leaves;
      const d = new Date(), now = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      const start = D === today && (!planned || Math.abs(between(planned, now)) < 180) ? now : planned;
      const stops = k === "arrived" && paidOnStops(person(run.driverId));
      return <Sheet key={k} title={run.left ? "When did it arrive?" : "When did it leave?"} onClose={close} onSave={(f) => {
        const t = f.get("time"), n = stops ? f.num("stops") : null;
        if (!t) return "Enter the time.";
        if (k === "arrived" && between(run.left, t) < 0) return `It left at ${clock(run.left)}. Enter a later time.`;
        if (!whole(n)) return "Enter the stops as a whole number, such as 12.";
        const trip = { name: run.routeName }, details = { [k]: t, ...(stops && { stops: n ?? "" }) };
        changeRuns((l) => setTrip(l, D, trip, undefined, details), k === "left" ? `${run.routeName} left at ${clock(t)}` : doneText(run.routeName, [{ ...run, ...details }], "completed"));
      }}>
        <p className="dim">{run.routeName}{planned ? `, planned for ${clock(planned)}` : ""}</p>
        <Text name="time" label="Time" type="time" value={start} />
        {stops && <Text name="stops" label={`Stops, for ${person(run.driverId).name}’s pay`} inputMode="numeric" value={run.stops} />}
      </Sheet>;
    }
    if (o.form === "trip") {
      const t = tripsOn(dispatches, D, routes).find((y) => y.name === o.name); if (!t) return gone;
      const run = t.run, who = run?.driverId && (person(run.driverId)?.name || run.driverName);
      const text = (d) => { const mine = dispatches.filter((y) => y.date === D && y.status !== "cancelled" && y !== run && eq(y.driverId, d.id)); return isOut(calloutLog, d.id, D) ? "Called out" : !canWork(d, D, days) ? "Off this day" : mine.length ? `On ${mine.length > 1 ? s_(mine.length, "trip") : mine[0].routeName || "a run"}` : t.route && eq(d.id, t.route.driverId) ? "Usual driver" : "Free"; };
      const rank = (d) => (run && eq(run.driverId, d.id) ? 0 : { "Usual driver": 1, Free: 2, "Off this day": 4, "Called out": 5 }[text(d)] || 3);
      const list = drivers.filter((d) => (d.status === "active" && drives(d)) || (run && eq(run.driverId, d.id))).sort((a, b) => rank(a) - rank(b));
      const truckList = [...new Set([...trucks.map((y) => y.name), run?.vehicleName].filter(Boolean))];
      return <Sheet key={`trip${t.name}`} title={t.name} onClose={close} onSave={(f) => {
        const d = person(f.get("driver")) || (run?.driverId && eq(f.get("driver"), run.driverId) ? { id: run.driverId, name: run.driverName } : null);
        const n = f.num("stops"), mi = f.num("miles"), left = later ? "" : f.get("left"), arrived = later ? "" : f.get("arrived");
        if (!whole(n) || !whole(mi)) return "Enter stops and miles as whole numbers, such as 42.";
        if (arrived && !left) return "Enter when it left too.";
        if (arrived && between(left, arrived) < 0) return "It can’t arrive before it leaves. Check the times.";
        if (!d && left) return "Pick who drove it.";
        const details = { vehicleName: f.get("truck") || "", stops: n ?? "", miles: mi ?? "", left, arrived };
        const learn = t.route && !t.route.driverId && d; // the first driver picked becomes the usual one
        const done = arrived && !run?.arrived;
        changeRuns((l) => setTrip(l, D, t, d, details), done ? doneText(t.name, [{ driverId: d.id, stops: n }], "completed") : d && !(run && eq(run.driverId, d.id)) ? `${d.name} is on ${t.name}` : "Saved",
          { also: learn ? { routes: (l) => l.map((y) => (y.id === t.route.id ? { ...y, driverId: d.id, vehicle: y.vehicle || details.vehicleName } : y)) } : undefined });
      }}>
        <Choice name="driver" label="Driver" value={[run ? run.driverId : ""]} options={[...list.map((d) => [d.id, d.name, text(d)]), ["", "Nobody yet"]]} />
        {truckList.length > 0 && <Choice name="truck" label="Truck" value={[run?.vehicleName || t.route?.vehicle]} options={truckList.map((y) => [y, y])} />}
        {!later && <div className="acts"><Text name="left" label="Left at" type="time" value={run?.left} /><Text name="arrived" label="Arrived at" type="time" value={run?.arrived} /></div>}
        <div className="acts"><Text name="miles" label="Miles" inputMode="numeric" value={t.miles} /><Text name="stops" label="Stops (optional)" inputMode="numeric" value={t.stops} /></div>
        {who && !run.left && <button type="button" onClick={() => {
          close();
          const out = { id: `out-${D}-${run.driverId}`, date: D, driverId: run.driverId, driverName: who };
          changeRuns((l) => tripCallOut(l, D, run.driverId), `${who} is marked as called out. Pick someone else.`, { also: { calloutLog: (l) => [out, ...l.filter((y) => y.id !== out.id)] } });
        }}>{who} called out</button>}
        {run && isExtra(run) ? <button type="button" onClick={() => setOpen({ form: "extra", id: run.id })}>Change this extra trip</button> : t.route && <button type="button" onClick={() => setOpen({ form: "usual", id: t.route.id })}>Change the usual trip</button>}
      </Sheet>;
    }
    if (o.form === "usual" || o.form === "extra") {
      const extra = o.form === "extra", old = o.id == null ? null : extra ? byId(o.id) : routes.find((y) => eq(y.id, o.id)); if (o.id != null && !old) return gone;
      return <Sheet key={o.form} title={extra ? (old ? "Change extra trip" : `Extra trip, ${low(near(D))}`) : old ? "Change the usual trip" : "Add a usual trip"} onClose={close} onSave={(f) => {
        const own = { origin: f.get("from"), destination: f.get("to"), leaves: f.get("leaves"), arrives: f.get("arrives"), miles: f.get("miles") };
        const name = extra ? "" : f.get("name"), pays = extra ? f.num("pays") : null;
        if (!extra && !name) return "Enter the trip name or number, such as Trip 101.";
        if (!own.origin || !own.destination) return "Enter where it goes from and to.";
        if (!own.leaves || !own.arrives) return "Enter when it leaves and arrives.";
        if (!whole(f.num("miles"))) return "Enter the miles as a whole number, or leave it empty.";
        if (extra) {
          if (pays == null || !(pays >= 0)) return "Enter what it pays, such as 95.";
          if (old) return void changeRuns(edit(old.id, { ...own, extra: pays }), "Saved");
          return void changeRuns((l) => addExtra(l, D, { ...own, extra: pays }), "Extra trip added. Pick a driver.");
        }
        if (routes.some((y) => y.id !== old?.id && y.name.trim().toLowerCase() === name.toLowerCase()) || /^extra trip/i.test(name)) return "Another trip already has this name.";
        const list = f.all("days").map(Number); if (!list.length) return "Pick the days it runs.";
        if (!whole(f.num("stops"))) return "Enter the stops as a whole number, or leave it empty.";
        const all = { ...own, name, stops: f.get("stops"), days: list, driverId: person(f.get("driver"))?.id ?? "", vehicle: f.get("truck") };
        // Trips already on the board for today or later, and not started, follow the new plan.
        const follow = (l) => l.map((d) => (d.routeName !== old.name || isExtra(d) ? d : { ...d, routeName: name, ...(d.date >= today && !d.left && { ...own, stops: all.stops }) }));
        change(old ? { routes: (l) => l.map((y) => (y.id === old.id ? { ...y, ...all } : y)), dispatches: follow }
          : { routes: (l) => [...l, { rate: "", stopRate: "", ratePerMile: "", driverPay: "", otherCosts: "", frequency: "Daily", notes: "", ...all, id: newId() }] }, old ? "Saved" : `${name} added`);
      }}>
        {!extra && <Text name="name" label="Trip name or number" maxLength={40} value={old?.name} />}
        <Text name="from" label="From" maxLength={60} value={old ? old.origin : routes[0]?.origin} />
        <Text name="to" label="To" maxLength={60} value={old?.destination} />
        <div className="acts"><Text name="leaves" label="Leaves" type="time" value={old?.leaves} /><Text name="arrives" label="Arrives" type="time" value={old?.arrives} /></div>
        <Text name="miles" label="Miles (optional)" inputMode="numeric" value={old?.miles} />
        {extra ? <Num name="pays" label="What USPS pays for it" value={old?.extra} /> : <>
          <Text name="stops" label="Stops (optional)" inputMode="numeric" value={old?.stops} />
          <Choice name="days" many label="Days it runs" value={old ? (old.days?.length ? old.days : [0, 1, 2, 3, 4, 5, 6]) : [1, 2, 3, 4, 5, 6]} options={DAYS.map((d, i) => [i, d])} />
          {working.length > 0 && <Choice name="driver" label="Usual driver" value={[old?.driverId ?? ""]} options={[...working.filter(drives).map((d) => [d.id, d.name]), ["", "Nobody yet"]]} />}
          {trucks.length > 0 && <Choice name="truck" label="Usual truck" value={[old?.vehicle || ""]} options={[...trucks.map((t) => [t.name, t.name]), ["", "None yet"]]} />}
        </>}
        {old && <button type="button" onClick={() => { close(); if (extra) changeRuns((l) => l.filter((d) => d.id !== old.id), "Extra trip removed"); else change({ routes: (l) => l.filter((y) => y.id !== old.id) }, `${old.name} removed. Its past days are kept.`); }}>Remove this trip</button>}
      </Sheet>;
    }
    if (o.form === "late") {
      const run = byId(o.id); if (!run) return gone;
      return <Sheet key={`late${o.id}`} title={`${run.routeName}, ${lateText(lateBy(run))} late`} onClose={close} onSave={(f) => {
        const why = f.get("why"); if (!why) return "Pick who caused the delay.";
        change({ dispatches: edit(run.id, { why, askBy: f.get("ask"), reply: f.get("reply") }) }, why === "usps" && !run.slip ? "Saved. Add the late slip when you have it." : "Saved");
      }}>
        <p className="dim">{near(run.date)}. Planned for {clock(run.arrives)}, arrived {clock(run.arrived)}.</p>
        <Choice name="why" label="Who or what caused it?" value={[run.why]} options={WHY} />
        {run.why === "usps" && (run.slip ? <Photo id={run.slipPhoto} getFile={p.getFile} /> : <button type="button" onClick={() => setOpen({ form: "paper", id: run.id, k: "slip" })}>Add the late slip</button>)}
        <Text name="ask" label="If USPS asked about it, answer by (optional)" type="date" value={run.askBy} />
        <Text name="reply" label="What you answered (optional)" maxLength={300} value={run.reply} />
      </Sheet>;
    }
    if (o.form === "paper") {
      const run = byId(o.id), slip = o.k === "slip"; if (!run) return gone;
      return <Sheet key={`paper${o.id}`} title={slip ? "Add the late slip" : "Extra trip paper"} onClose={close} onSave={async (f) => {
        const file = f.file("photo"); let doc = null;
        if (file) {
          let url; try { url = await shrink(file); } catch { return "That photo could not be read. Try a JPG or PNG."; }
          const id = newId();
          if (!await p.saveFile(id, url)) return "The photo did not upload. Check your connection and try again.";
          doc = { id, name: `${slip ? "Late slip" : "Extra trip paper"}, ${run.routeName}`, type: "Other", date: run.date, linkedTo: run.driverName || "", notes: "", fileName: "paper.jpg", fileSize: Math.round(url.length * 0.75), hasFile: true, createdDate: today };
        }
        change({ dispatches: edit(run.id, { [o.k]: true, [`${o.k}Photo`]: doc?.id ?? null }), ...(doc && { documents: (l) => [doc, ...l] }) }, slip ? "Late slip saved" : "Paper saved");
      }}>
        <p className="dim">{run.routeName}, {low(near(run.date))}. {slip ? "This is the paper from USPS that says the delay was theirs. Keep it in case you ask to be paid for the wait." : "This is the signed USPS paper for this trip. Without it, the trip may not be paid."}</p>
        <label className="f">Photo<input type="file" name="photo" accept="image/*" /></label>
        <p className="dim">You can save without a photo if you keep the paper itself.</p>
      </Sheet>;
    }
    return null;
  };

  return { Today, Late, attention, form };
}
