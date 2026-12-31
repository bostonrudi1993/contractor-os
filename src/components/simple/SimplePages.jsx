import { useEffect, useRef, useState } from "react";
import "./simple.css";
import { isoDate, parseDay, daysUntil } from "../../dates.js";
import { isLinkedExpense } from "../../money.js";
import { filingStatus } from "../../filings.js";
import { merge } from "../../merge.js";
import { DEFAULT_WEEK_START, addDays, cents, leftOn, money as fromCents, paysByStop, personWeek, planOf, planText, weekStartOf } from "../../paySheet.js";
import { runOf, setCrew, setRun, lastCrewDay, copyCrews, keptPay, syncPayDays, truckMiles, nextService, renameIn, papersOf, setPapers } from "../../crew.js";
import { tr } from "../../spanish/index.js";
import LanguageSwitch from "../shared/LanguageSwitch.jsx";
import { Icon, Text, Num, Choice, Sheet } from "./ui.jsx";
import { Bars, Face, Fleet, Hero, Tiles, Truck as TruckPicture, Warn, attentionTile } from "./Dash.jsx";
import { crewOwed, moneyBars, moneyByDay } from "../../week.js";
import { STANDBY, drives, withHelp } from "../../routeDay.js";
import routePages from "./RoutePages.jsx";
import LoginCard from "./LoginCard.jsx";
import loadPages from "./LoadPages.jsx";
import PhoneTour, { tourSteps } from "./PhoneTour.jsx";
import { needsSetup, setupSteps } from "./setupSteps.js";

// The simple version of the app: five pages and one Add button, made for a phone.
// Used by every contractor type. What only FedEx Ground, Amazon and USPS contractors have is in RoutePages.jsx and TripPages.jsx,
// and what only owner-operators have is in LoadPages.jsx.
// It reads and writes the same data as the older pages, so nothing has to be typed in twice.
// The older pages are still there, under More.

// Each page and the older page it belongs with. The plan and role rules are written for the older names.
export const SIMPLE_PAGES = { dashboard: "dashboard", people: "drivers", trucks: "fleet", money: "finance", damages: "claims", check: "settlement", score: "scorecard", late: "dispatch", loads: "dispatch", calc: "dashboard", more: "dashboard" };
const TABS = [["dashboard", "Today", "today"], ["people", "People", "people"], ["trucks", "Trucks", "trucks"], ["money", "Money", "money"], ["more", "More", "more"]];
const TABS_OTR = TABS.map((t) => (t[0] === "people" ? ["loads", "Loads", "load"] : t)); // People is under More
const MORE = [
  ["Work", [["damages", "Damages", "Broken items, photos and who pays"], ["dispatch", "Run history", "Past runs and the delivery checklist"], ["routes", "Routes", "Pay, stops and profit for each route"], ["stopprofit", "Profit per day", "What a day of stops earned"], ["contracts", "Contracts", "Renewal dates and terms"], ["contacts", "Phone book", "Stores, shops, insurance"]]],
  ["Money and pay", [["payroll", "Weekly pay sheet", "Days, deductions, pay history"], ["invoices", "Invoices", "Who still owes you"], ["finance", "Full money records", "Monthly totals and spreadsheet import"]]],
  ["Paperwork", [["compliance", "Deadlines", "Government filings and all due dates"], ["documents", "Files", "Every document you have uploaded"], ["drivers", "Hiring and safety", "Hiring checklist, hours and incidents"], ["fleet", "Truck logs", "Service, tires, fuel and miles"], ["reports", "Reports", "Printable reports and alerts"], ["lender", "Loan report", "What a bank asks for"]]],
  ["Company", [["settings", "Settings", "Company details and your plan"], ["users", "Logins", "Who can sign in"], ["data", "Backup", "Download or restore your data"], ["fmcsa", "Safety record lookup", "Look up a USDOT number"]]],
];
// FedEx Ground has no Damages page. It has the pay check, and its routes also hold missing packages.
const MORE_FEDEX = MORE.map(([title, list]) => [title, title === "Work" ? [
  ["check", "FedEx pay check", "What FedEx should pay against what it paid"], ["driverschedule", "Planned shifts", "Shifts your drivers can see"],
  ...list.filter(([id]) => id !== "damages").map((x) => (x[0] === "routes" ? ["routes", "Routes", "Profit, trip sheets and missing packages"] : x[0] === "dispatch" ? ["dispatch", "Run history", "Past runs"] : x[0] === "contacts" ? ["contacts", "Phone book", "Terminal, shops, insurance"] : x)),
] : list]);
// Amazon routes are new every day, so its Routes page is only for profit and missing packages.
const MORE_AMAZON = MORE_FEDEX.map(([title, list]) => [title, title === "Work" ? [
  ["check", "Amazon pay check", "What Amazon should pay against what it paid"], ["score", "Scorecard", "Each driver’s numbers and who to talk to"],
  ...list.slice(1).map((x) => (x[0] === "routes" ? ["routes", "Routes", "Profit and missing packages"] : x[0] === "contacts" ? ["contacts", "Phone book", "Station, shops, insurance"] : x)),
] : list.map((x) => (x[0] === "fleet" ? ["fleet", "Van logs", x[2]] : x))]);
// USPS runs timed trips. Shifts and stop profit don't exist for it.
const MORE_USPS = MORE_FEDEX.map(([title, list]) => [title, title === "Work" ? [
  ["check", "USPS pay check", "Contract pay and extra trips owed"], ["late", "Late trips", "Reasons, late slips and answers to USPS"], ["scorecard", "Scorecard", "Weekly numbers for your company"],
  ...list.slice(1).filter(([id]) => id !== "driverschedule" && id !== "stopprofit").map((x) => (x[0] === "routes" ? ["routes", "Routes", "Profit and older trip sheets"] : x[0] === "contracts" ? ["contracts", "Contracts and bids", "Renewal dates and routes you bid on"] : x[0] === "contacts" ? ["contacts", "Phone book", "Post offices, shops, insurance"] : x)),
] : list]);
// Owner-operators haul loads for brokers. People is here, because most drive the truck themselves.
const MORE_OTR = MORE.map(([title, list]) => [title, title === "Work" ? [
  ["people", "People", "You and anyone who drives for you"], ["check", "Broker pay check", "What brokers should pay against what they paid"], ["boards", "Load boards", "Links to the boards you use"],
  ["brokers", "Brokers", "Ratings, notes and who to avoid"], ["contacts", "Phone book", "Shops, insurance and others"], ["analyze", "AI load review", "A second opinion on a load"], ["deadmiles", "Empty miles", "Your older empty miles log"], ["dispatch", "Run history", "Every load and run"],
] : list]);
export const SIMPLE_NAMES = Object.fromEntries([["scorecard", "Scorecard"], ...[...MORE, ...MORE_OTR, ...MORE_USPS, ...MORE_FEDEX].flatMap(([, l]) => l.map(([id, name]) => [id, name]))]);

// The picture on each tile under More.
const MORE_ICONS = { damages: "damage", dispatch: "clock", routes: "route", stopprofit: "chart", contracts: "paper", contacts: "phone", payroll: "today", invoices: "in", finance: "money", compliance: "clock", documents: "paper", drivers: "shield", fleet: "repair", reports: "chart", lender: "chart", settings: "settings", users: "people", data: "in", fmcsa: "search", check: "money", driverschedule: "today", score: "star", scorecard: "star", late: "damage", people: "people", boards: "load", brokers: "star", analyze: "spark", deadmiles: "route" };

const TRUCK_PAPERS = [["insuranceExpiry", "Insurance"], ["registration", "Registration"], ["dotInspection", "Inspection"], ["ifta", "Fuel tax (IFTA)"], ["irp", "Plates (IRP)"]];
const PERSON_PAPERS = [["cdlExpiry", "License"], ["medCardExpiry", "Medical card"], ["mvrDue", "Driving record check"], ["drugTest", "Drug test"], ["annualReview", "Yearly review"]];
const OUT_KINDS = [["insurance", "Insurance"], ["tolls", "Tolls"], ["phone", "Phone"], ["equipment", "Supplies"], ["permits", "Permits"], ["other", "Other"]];
const TRUCK_LIMITS = { solo: 1, fleet: 5, enterprise: Infinity };

const eq = (a, b) => String(a) === String(b);
const amount = (x) => parseFloat(x) || 0;
const $ = (n) => fromCents(cents(n));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const miles = (n) => n.toLocaleString("en-US");
const names = (list) => list.join(", ").replace(/, ([^,]*)$/, `${tr(" and ")}$1`);
const fmt = (d, o = { month: "short", day: "numeric" }) => parseDay(d).toLocaleDateString("en-US", o);
const near = (d) => (d ? { 0: "Today", 1: "Tomorrow", "-1": "Yesterday" }[daysUntil(d)] || fmt(d, { weekday: "short", month: "short", day: "numeric" }) : "No date");
const due = (d) => {
  const n = daysUntil(d);
  if (n === null) return { text: "Add the date", tone: "dim" };
  if (n < 0) return { text: `Expired ${fmt(d)}`, tone: "bad", soon: true };
  if (n <= 30) return { text: n === 0 ? "Expires today" : `${n} ${n === 1 ? "day" : "days"} left`, tone: "warn", soon: true };
  return { text: `Good until ${fmt(d, { month: "short", day: "numeric", year: "numeric" })}`, tone: "dim" };
};
const isHelper = (p) => !drives(p);
const jobOf = (p) => (["Owner", "Helper", "Dispatcher", "Backup driver", STANDBY].includes(p.job) ? p.job : "Driver");
const isOpen = (c) => !["Resolved", "Denied"].includes(c.claimStatus);
const claimCost = (c) => (c.claimAmount !== "" && c.claimAmount != null ? amount(c.claimAmount) : c.estimatedValue !== "" && c.estimatedValue != null ? amount(c.estimatedValue) : null);

const shrink = (file, max = 1200) => new Promise((ok, no) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onerror = () => { URL.revokeObjectURL(url); no(new Error("unreadable")); };
  img.onload = () => {
    const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.75));
  };
  img.src = url;
});

export default function SimplePages(p) {
  const { screen, subScreen, go, locked, children, compliance, drivers, maintenance, fuelLog, odometer, expenses, revenue, dispatches, paySheet, payroll, damageClaims, invoices, contracts, filings, documents, settings, isOwner, currentTier } = p;
  const az = p.segment === "amazon", fx = p.segment === "fedex", us = p.segment === "usps", otr = p.segment === "otr", rt = fx || az || us; // rt: works by routes or trips, not by crews on trucks
  const vans = (text) => (az ? text.replace(/truck/g, "van").replace(/Truck/g, "Van") : text);
  const byStops = paysByStop(p.segment);
  const hasDamages = !rt && !otr && !locked("damages");
  const today = isoDate();
  const [picked, setPicked] = useState(null); // a day chosen with the arrows. Empty means today, also after midnight.
  const [range, setRange] = useState(30);
  const [show, setShow] = useState("all");
  const [open, setOpen] = useState(null); // the panel on screen: { form, ... }
  const [toast, setToast] = useState(null);
  const [bar, setBar] = useState(null); // the bar tapped in the chart on Money. Empty means the newest.
  const [kept, setKept] = useState([]); // pay days to ask about, after a run was taken off Done
  const pushed = useRef(0);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const D = picked || today;
  const trucks = compliance.trucks;
  const truckKind = otr ? "semi" : fx || az ? "van" : "box"; // which truck is drawn
  const working = drivers.filter((d) => d.status === "active");
  const person = (id) => drivers.find((d) => eq(d.id, id));
  const logs = { odometer, fuelLog, maintenance };
  const say = (text, undo) => setToast({ text, undo });
  const close = () => setOpen(null);
  const newId = () => { pushed.current = Math.max(Date.now(), pushed.current + 1); return pushed.current; };

  // Every change goes through here. changes = { drivers: (list) => newList, ... }.
  // Undo works like the two-person merge: it takes back only what this change did, so anything
  // saved by someone else in the meantime stays.
  const change = (changes, text) => {
    const steps = Object.entries(changes).map(([name, fn]) => {
      const before = p.savedState[name], after = fn(before);
      p.savedSetters[name](fn);
      return { name, before, after };
    });
    if (text) say(text, () => steps.forEach(({ name, before, after }) => p.savedSetters[name]((now) => merge(after, before, now))));
    else setToast(null);
  };

  // Change who is on which truck or route, and keep the pay sheet in step with runs marked Done.
  // only: which people's pay may change. also: other changes to save with it.
  const changeRuns = (fn, text, { only = () => true, also } = {}) => {
    const after = fn(dispatches);
    const forPay = withHelp(after); // stops another driver took count for that driver
    const ids = new Set([...withHelp(dispatches), ...forPay].filter((r) => r.date === D).map((r) => String(r.driverId)));
    const crew = drivers.filter((d) => ids.has(String(d.id)) && only(d));
    const sync = (sheet) => syncPayDays(sheet, payroll, forPay, D, crew, rt, byStops);
    const added = sync(paySheet).length - paySheet.length;
    change({ dispatches: fn, paySheet: sync, ...also }, typeof text === "function" ? text(added) : text);
    if (!locked("payroll")) setKept(keptPay(sync(paySheet), payroll, withHelp(dispatches), forPay, D, crew, rt));
  };
  const paidOnStops = (d) => !!d && planOf(d, byStops).kind !== "day";
  // What to say when a truck or route is marked Done, or taken back.
  const doneText = (name, rows, status) => (added) => {
    if (status !== "completed") return added < 0 ? "Taken back off the pay sheet" : "";
    const who = rows.map((r) => ({ r, d: person(r.driverId) })).filter((x) => x.d);
    const unset = who.filter(({ d }) => !(d.payType === "per_day" || (byStops && d.payType === "per_stop")) || !(amount(d.payRate) > 0)).map(({ d }) => d.name);
    if (unset.length) return rt ? `${name} is done. ${names(unset)} has no pay by the day or stop set, so nothing was added to the pay sheet.` : `${name} is done. ${names(unset)} has no daily pay set, so no pay day was added.`;
    const empty = who.filter(({ r, d }) => d.payType === "per_stop" && !(parseInt(r.stops) > 0)).map(({ d }) => d.name);
    if (empty.length) return `${name} is done. Add the stops, so the pay for ${names(empty)} goes on the pay sheet.`;
    return added > 0 ? `${name} is done. The day is on the pay sheet.` : `${name} is done. The pay sheet already had this day.`;
  };

  const owesOf = (id) => paySheet.filter((r) => r.type === "debt" && eq(r.driverId, id)).map((debt) => ({ debt, left: leftOn(paySheet, debt) })).filter((x) => x.left > 0);
  const papersFor = (d) => papersOf(d, compliance.drivers) || {};
  const personPapers = (d) => { const c = papersFor(d); return [...PERSON_PAPERS.slice(0, 2), ...(us ? [["badgeExpiry", "Postal badge"]] : []), ...PERSON_PAPERS.slice(2)].filter(([k], i) => i === 0 || (i === 1 && !isHelper(d)) || k === "badgeExpiry" || c[k]).map(([k, label]) => ({ k, label, date: c[k] || "" })); };
  const truckPapers = (t) => TRUCK_PAPERS.filter(([k], i) => i < 3 || t[k]).map(([k, label]) => ({ k, label, date: t[k] || "" }));
  const service = (t) => {
    const now = truckMiles(t, logs), at = nextService(t, maintenance), left = now != null && at ? at - now : null;
    return { now, at, left, soon: left != null && left <= 1000, text: left == null ? "No next service set" : left > 0 ? `Service in ${miles(left)} miles` : "Service is due now" };
  };
  const Meter = ({ s }) => s.left != null && <span className="meter"><i className={s.soon ? "hot" : ""} style={{ width: `${Math.max(4, Math.min(100, 100 - s.left / 50))}%` }} /></span>;

  // ── Lists used on more than one page ──
  const Papers = ({ list, onPick }) => (
    <ul className="li">{list.map((x) => { const d = due(x.date); return <li key={x.k}><button onClick={() => onPick(x)}><span>{x.label}</span><span className={`r ${d.tone}`}>{d.text}</span></button></li>; })}</ul>
  );
  const Claim = ({ c }) => {
    const cost = claimCost(c);
    return (
      <li><button onClick={() => setOpen({ form: isOpen(c) ? "settle" : "settled", id: c.id })}>
        <span><strong>{c.itemDescription || c.damageDescription || "Damage"}</strong><span className="dim">{[near(c.date), names(crewNames(c)), c.customerAddress, c.photoId && "has a photo"].filter(Boolean).join(", ")}</span></span>
        <span className="r">{cost != null && <span className="num r24">{$(cost)}</span>}<span className={`dim ${isOpen(c) ? "warn" : "ok"}`} style={{ display: "block" }}>{!isOpen(c) ? "Settled" : cost == null ? "No amount yet" : "Open"}</span></span>
      </button></li>
    );
  };
  const crewIds = (c) => c.crewIds || (c.driverId ? [String(c.driverId)] : []);
  const crewNames = (c) => (crewIds(c).length ? crewIds(c).map((id) => person(id)?.name).filter(Boolean) : c.driverName ? [c.driverName] : []);

  // Fuel and repairs live in their own logs, each with a matching expense.
  const fuelRow = (f) => ({ key: `f${f.id}`, kind: "fuel", id: f.id, date: f.date, title: "Fuel", sub: [f.truckName, amount(f.gallons) > 0 && `${f.gallons} gallons`], amount: amount(f.totalCost) });
  const repairRow = (m) => ({ key: `m${m.id}`, kind: "repair", id: m.id, date: m.date, title: m.type || "Repair", sub: [m.truckName, m.notes], amount: amount(m.cost) });
  const outRow = (e) => {
    const f = e.source === "fuel_log" && fuelLog.find((x) => isLinkedExpense(e, "fuel_log", x, x.totalCost));
    const m = e.source === "maintenance_log" && maintenance.find((x) => isLinkedExpense(e, "maintenance_log", x, x.cost));
    if (f) return fuelRow(f);
    if (m) return repairRow(m);
    const kind = e.source === "payroll" ? "pay" : e.source === "damage_claim" ? "claimcost" : "out";
    return { key: `e${e.id}`, kind, id: e.id, date: e.date, title: e.description || cap((e.category || "other").replace(/_/g, " ")), sub: [kind === "pay" ? "Pay" : cap((e.category || "other").replace(/_/g, " ")), e.vehicle], amount: amount(e.amount), claimId: e.sourceId };
  };
  const inRow = (r) => ({ key: `r${r.id}`, kind: "in", id: r.id, date: r.date, title: r.description || "Money in", sub: ["Money in", r.vehicle], amount: amount(r.amount) });
  const openEntry = (x) => {
    if (x.kind === "pay") return say("This came from payroll. Change it on the pay sheet.");
    if (x.kind === "claimcost") return damageClaims.some((c) => eq(c.id, x.claimId)) ? setOpen({ form: "settled", id: x.claimId }) : setOpen({ form: "out", id: x.id });
    setOpen({ form: x.kind, id: x.id });
  };
  const Entries = ({ list, empty }) => (
    <ul className="li">{list.length ? list.map((x) => (
      <li key={x.key}><button onClick={() => openEntry(x)}>
        <span><strong>{x.title}</strong><span className="dim">{[near(x.date), ...x.sub].filter(Boolean).join(", ")}</span></span>
        <span className={`num r r24 ${x.kind === "in" ? "ok" : ""}`}>{x.kind === "in" ? "+" : ""}{$(x.amount)}</span>
      </button></li>
    )) : <li><div className="in dim">{empty}</div></li>}</ul>
  );

  // ── Today ──
  const attention = () => {
    const list = [];
    const add = (label, date, to) => { const d = due(date); if (d.soon) list.push({ n: daysUntil(date), label, ...d, to }); };
    if (!locked("people")) working.forEach((d) => personPapers(d).forEach((x) => add(`${d.name}, ${x.label.toLowerCase()}`, x.date, ["people", String(d.id)])));
    trucks.forEach((t) => {
      truckPapers(t).forEach((x) => add(`${t.name}, ${x.label.toLowerCase()}`, x.date, ["trucks", String(t.id)]));
      const s = service(t);
      if (s.soon) list.push({ n: s.left > 0 ? 15 : -1, label: `${t.name}, service`, text: s.left > 0 ? `${miles(s.left)} miles left` : "Due now", tone: s.left > 0 ? "warn" : "bad", to: ["trucks", String(t.id)] });
    });
    if (!locked("contracts")) contracts.filter((c) => c.status !== "expired").forEach((c) => add(`${c.name}, contract`, c.renewalDate, ["contracts"]));
    filings.filter((f) => filingStatus(f) === "Overdue").forEach((f) => list.push({ n: -1, label: f.name, text: "Overdue", tone: "bad", to: ["compliance"] }));
    if (special) list.push(...special.attention());
    const n = damageClaims.filter(isOpen).length;
    if (n && hasDamages) list.push({ n: 20, label: `${n} open ${n === 1 ? "damage" : "damages"}`, text: "Not settled", tone: "warn", to: ["damages"] });
    return list.sort((a, b) => a.n - b.n);
  };

  const dayBar = () => (
    <div className="day">
      <button aria-label="Day before" onClick={() => setPicked(addDays(D, -1))}>‹</button><h1>{near(D)}</h1>
      <button aria-label="Day after" onClick={() => setPicked(addDays(D, 1))}>›</button>
    </div>
  );
  // ── The dashboard on top of Today ──
  // Money in for the week of the day on screen. Tapping a bar opens that day. Someone who can't open Money sees the work instead.
  const startsOn = settings.payWeekStart ?? DEFAULT_WEEK_START, payStart = weekStartOf(today, startsOn);
  const Top = (work) => {
    const start = weekStartOf(D, startsOn), days = moneyByDay(revenue, start, today), on = days.findIndex((d) => d.date === D);
    const sum = days.reduce((n, d) => n + d.in, 0), money = !locked("money"); // also shown before anything is filled in, so the dashboard is always there
    return (
      <Hero tour="dash" big={money ? fromCents(Math.round(sum / 100) * 100) : !mustSetup && work ? work.value : null} sub={money ? `Money in ${start === weekStartOf(today, startsOn) ? "this week" : `${fmt(start)} to ${fmt(addDays(start, 6))}`}` : !mustSetup && work?.label}>
        {otr ? <div className="row"><h1>Today</h1><p>{fmt(today, { weekday: "long", month: "short", day: "numeric" })}</p></div> : dayBar()}
        {money && sum > 0 && <div className="after"><Bars bars={days.map((d) => ({ ...d, name: fmt(d.date, { weekday: "long" }) }))} on={on} onPick={(i) => setPicked(days[i].date)} /><p>{fmt(D, { weekday: "long" })}: {D > today ? "nothing yet" : `${fromCents(days[on].in)} came in`}</p></div>}
        {money && !sum && start === payStart && <div className="after"><button onClick={() => setOpen({ form: "in" })}>Add money in</button></div>}
      </Hero>
    );
  };
  const crewTile = () => {
    if (locked("payroll")) return null;
    const o = crewOwed(paySheet, payroll, payStart);
    return { label: "Crew pay owed", value: fromCents(o.now + o.before), note: o.before > 0 ? `${fromCents(o.before)} is from last week` : "This pay week so far", onClick: () => go("payroll") };
  };
  // own = the tiles that only this type of business has
  const Numbers = (...own) => <Tiles tiles={[own[0], otr ? null : crewTile(), ...own.slice(1), attentionTile(attention().length)]} />;
  const Attention = () => {
    const list = attention();
    const rows = (some) => <ul className="li">{some.map((x) => <li key={x.label + x.text}><button onClick={() => go(...x.to)}><span className={`sx-ic ${x.tone}`}><Icon name="damage" /></span><span style={{ flex: 1 }}><strong>{x.label}</strong><span className={x.tone}>{x.text}</span></span></button></li>)}</ul>;
    return (
      <section className="stack att" id="sx-attention">
        <h2>{list.length ? "Needs attention" : "Nothing needs attention"}</h2>
        {list.length > 0 && rows(list.slice(0, 5))}
        {list.length > 5 && <details><summary>Show {list.length - 5} more</summary>{rows(list.slice(5))}</details>}
      </section>
    );
  };

  const Today = () => {
    const names_ = trucks.map((t) => t.name);
    const runs = trucks.map((t) => ({ t, ...runOf(dispatches, D, t.name) }));
    const out = runs.filter((r) => r.rows.length);
    const on = new Set(out.flatMap((r) => r.rows.map((x) => String(x.driverId))));
    const off = working.filter((d) => !on.has(String(d.id)));
    const loose = dispatches.filter((d) => d.date === D && d.status !== "cancelled" && !names_.includes(d.vehicleName));
    const from = !out.length && lastCrewDay(dispatches, D, names_);
    const later = daysUntil(D) > 0;
    const setStatus = (t, rows, status) => changeRuns((x) => setRun(x, D, t.name, { status }), doneText(t.name, rows, status));
    const finished = out.filter((r) => r.status === "completed"), stops = (list) => list.reduce((n, r) => n + r.stops, 0), all = stops(out);
    const openClaims = damageClaims.filter(isOpen), claims = openClaims.reduce((n, c) => n + (claimCost(c) || 0), 0);
    return (
      <>
        {Top({ value: `${finished.length} of ${out.length}`, label: "Trucks done" })}
        {out.length > 0 && !locked("dispatch") && <Fleet title="On the road" kind={truckKind} words={["Not out", "Out", "Done"]} items={runs.map(({ t, rows, status, stops: n }) => {
          const state = status === "completed" ? 2 : status === "in_progress" || status === "issue" ? 1 : 0;
          return { id: t.id, name: t.name, state, note: !rows.length ? "No crew" : status === "issue" ? "Problem" : [["Not out", "Out", "Done"][state], n > 0 && state > 0 && `${n} ${n === 1 ? "stop" : "stops"}`].filter(Boolean).join(", ") };
        })} />}
        {Numbers(out.length > 0 && !locked("dispatch") && (all > 0 ? { label: "Stops finished", value: `${stops(finished)} of ${all}`, part: stops(finished) / all } : { label: "Trucks done", value: `${finished.length} of ${out.length}`, part: finished.length / out.length }),
          hasDamages && { label: "Open damages", value: claims > 0 ? $(claims) : openClaims.length, note: openClaims.length ? `${openClaims.length} not settled` : "All settled", onClick: () => go("damages") })}
        {Setup()}
        <div className={`two ${out.length ? "dash" : ""}`}>
          <section className="stack">
            {locked("dispatch") ? <Locked what="Daily crews" id="dispatch" /> : trucks.length > 0 && working.length > 0 && <p className="dim">{out.length ? `${out.length} ${out.length === 1 ? "truck" : "trucks"}, ${on.size} ${on.size === 1 ? "person" : "people"}, ${out.reduce((s, r) => s + r.stops, 0)} stops` : `Nobody is on a truck ${daysUntil(D) === 0 ? "today" : daysUntil(D) === 1 ? "tomorrow" : "this day"} yet.`}</p>}
            {!locked("dispatch") && <>
              {from && working.length > 0 && <button className="main" onClick={() => changeRuns((x) => copyCrews(x, from, D, names_, working), "Crews copied")}>Same crews as {daysUntil(from) >= -1 && daysUntil(from) <= 1 ? near(from).toLowerCase() : near(from)}</button>}
              <div className="grid board">{runs.map(({ t, rows, status, stops }) => (
                <article className="card" key={t.id} id={`run-${t.id}`}>
                  <div className="row"><h3>{t.name}</h3>{rows.length > 0 && <button aria-label={`${t.name}, ${stops} stops, change`} onClick={() => setOpen({ form: "stops", id: t.id, stops })}>{stops ? `${stops} ${stops === 1 ? "stop" : "stops"}` : "Add stops"}</button>}</div>
                  <button className="crew" onClick={() => (working.length ? setOpen({ form: "crew", id: t.id }) : setOpen({ form: "person" }))}>{rows.length ? names([...new Set(rows.map((r) => person(r.driverId)?.name || r.driverName))]) : <span className="dim">Tap to pick the crew</span>}</button>
                  {on.size > 0 && rows.length === 1 && out.some((r) => r.rows.length > 1) && <p className="warn">Only one person on this truck</p>}
                  {rows.length > 0 && !later && <div className="seg">{[["assigned", "Not out"], ["in_progress", "Out"], ["completed", "Done"]].map(([k, label]) => <button key={k} className={k} aria-pressed={status === k} onClick={() => status !== k && setStatus(t, rows, k)}>{label}</button>)}</div>}
                  {status === "issue" && <p className="bad">A problem was reported on this run</p>}
                  {rows.length > 0 && !later && !locked("damages") && <button onClick={() => setOpen({ form: "damage", truck: t.id })}>Report damage</button>}
                </article>
              ))}</div>
              {loose.length > 0 && <><h2>Other runs</h2><ul className="li">{loose.map((d) => <li key={d.id}><button onClick={() => go("dispatch")}><span>{d.driverName}</span><span className="r dim">{d.routeName || [d.origin, d.destination].filter(Boolean).join(" to ") || "No truck"}</span></button></li>)}</ul></>}
              {out.length > 0 && off.length > 0 && <p className="dim">Not working: {off.map((d) => d.name).join(", ")}</p>}
              {trucks.length > 0 && working.length > 0 && <p className="dim">When a truck is marked done, its crew gets that day on the weekly pay sheet.</p>}
            </>}
          </section>
          {Attention()}
        </div>
      </>
    );
  };
  // ── Filling in Today for the first time ──
  // Shown until Today has something on it. After that the leftover steps can be hidden, for the whole company.
  const setup = setupSteps({ segment: p.segment, locked, vans, trucks, working, routes: p.routes, dispatches, settings, D, addTruck: () => addTruck() });
  const mustSetup = needsSetup(setup), showSetup = mustSetup || (!p.setupHidden && setup.some((x) => !x.done));
  const nextStep = setup.find((x) => !x.done && !x.wait);
  const openStep = (x) => (typeof x.open === "function" ? x.open() : setOpen(x.open));
  const Setup = () => showSetup && (
    <section className="card" aria-label="Set up Today">
      <div><h2>{mustSetup ? "Fill in Today" : "Almost set up"}</h2><p className="dim">{mustSetup ? "The numbers above fill in as you add things. Do these in order." : "Today is ready to use. These steps are still open."}</p></div>
      <ol className="sx-steps">{setup.map((x, i) => (
        <li key={x.id} className={x.done ? "done" : x === nextStep ? "now" : ""}>
          <span className="n" aria-hidden="true">{x.done ? "✓" : i + 1}</span>
          <div><strong>{x.title}{x.done && <span className="sx-hidden"> (done)</span>}</strong>
            {!x.done && <p className="dim">{x.wait || x.text}{!x.wait && x.optional && mustSetup && " You can do this later."}</p>}
            {!x.done && !x.wait && <button className={x === nextStep ? "main" : ""} data-tour={x === nextStep ? "setup" : undefined} onClick={() => openStep(x)}>{x === nextStep ? "Start this step" : "Do this one"}</button>}</div>
        </li>
      ))}</ol>
      {!mustSetup && <button onClick={p.hideSetup}>Hide these steps</button>}
    </section>
  );
  const Locked = ({ what, id }) => <div className="card"><strong>{what} are part of the Fleet plan</strong><button onClick={() => p.onLocked(id)}>See the plans</button></div>;

  // ── People ──
  const payText = (d) => (otr && d.payType === "per_day" && !(amount(d.payRate) > 0) ? "Not on the pay sheet" : d.payType === "per_mile" && amount(d.payRate) > 0 ? `$${amount(d.payRate)} a mile` : d.payType === "per_day" ? (amount(d.payRate) > 0 ? planText(planOf(d, byStops)) : "No daily pay yet") : byStops && d.payType === "per_stop" && amount(d.payRate) > 0 ? planText(planOf(d, true)) : `Paid ${{ per_mile: "by the mile", per_stop: "by the stop", percentage: "a share", hourly: "by the hour", salary: "a salary" }[d.payType] || "another way"}`);
  const People = () => {
    const here = drivers.filter((d) => d.status !== "terminated"), gone = drivers.filter((d) => d.status === "terminated");
    const canPay = !locked("payroll"), payDays = Array.from({ length: 7 }, (_, i) => addDays(payStart, i));
    const loose = compliance.drivers.filter((c) => !drivers.some((d) => papersOf(d, compliance.drivers) === c));
    return (
      <>
        <Hero back={otr && <div><button onClick={() => go("more")}>‹ More</button></div>} title="People" side={<button onClick={() => setOpen({ form: "person" })}>Add a person</button>}
          big={!here.length ? null : canPay && !otr ? crewTile().value : here.length} sub={!here.length ? null : canPay && !otr ? `Crew pay owed. ${crewTile().note}.` : here.length === 1 ? "Person" : "People"} />
        {rt && here.length > 0 && <div className="seg" style={{ maxWidth: 320 }}>{[[null, "List"], ["week", "Week"]].map(([id, text]) => <button key={text} aria-pressed={(subScreen === "week" ? "week" : null) === id} onClick={() => go("people", id)}>{text}</button>)}</div>}
        {!here.length && <p className="dim">Nobody yet. Add the people who {rt || otr ? "drive for you" : "drive and help on your trucks"}.</p>}
        {rt && subScreen === "week" ? special.Week() : <><div className="grid">{here.map((d) => {
          const owes = owesOf(d.id).reduce((s, x) => s + x.left, 0);
          const pay = canPay && personWeek(paySheet, payroll, d.id, payStart), worked = pay ? pay.rows.filter((r) => r.type === "day").map((r) => r.date) : [], due_ = pay ? pay.due.send : 0;
          return (
            <button key={d.id} className="card" onClick={() => go("people", String(d.id))}>
              <span className="row"><Face name={d.name} on={worked.includes(today)} /><span style={{ flex: 1 }}><strong>{d.name}</strong><span className="dim">{jobOf(d)}, {payText(d)}</span></span>{due_ > 0 ? <span className="num r24">{fromCents(due_)}</span> : pay?.settled && <span className="ok">Paid</span>}</span>
              {worked.length > 0 && <span className="sx-days" role="img" aria-label={`Worked ${names(worked.map((day) => fmt(day, { weekday: "long" })))} this pay week`}>{payDays.map((day) => <span key={day}>{fmt(day, { weekday: "short" })}<b className={worked.includes(day) ? "on" : ""}>{worked.includes(day) && <Icon name="check" />}</b></span>)}</span>}
              {d.status === "on_leave" && <span className="dim">On leave</span>}
              {personPapers(d).some((x) => due(x.date).soon) && <span className="wrap">{personPapers(d).filter((x) => due(x.date).soon).map((x) => <Warn key={x.k} tone={due(x.date).tone}>{x.label}: {due(x.date).text.toLowerCase().replace(/expired (\w)/, (m, c) => `expired ${c.toUpperCase()}`)}</Warn>)}</span>}
              {owes > 0 && <span className="dim">Owes {fromCents(owes)}</span>}
            </button>
          );
        })}</div>
        {loose.length > 0 && <><h2>Only in Deadlines</h2><p className="dim">These names have license dates but are not on your people list.</p><ul className="li">{loose.map((c) => <li key={c.id}><button onClick={() => setOpen({ form: "person", name: c.name })}><span>{c.name}</span><span className="r">Add</span></button></li>)}</ul></>}
        {gone.length > 0 && <details><summary>No longer working here ({gone.length})</summary><ul className="li">{gone.map((d) => <li key={d.id}><button onClick={() => go("people", String(d.id))}><span>{d.name}</span></button></li>)}</ul></details>}</>}
      </>
    );
  };
  const Person = ({ d }) => {
    const week = Array.from({ length: 7 }, (_, i) => addDays(today, -i)).map((day) => [day, withHelp(dispatches).filter((r) => r.date === day && r.status !== "cancelled" && eq(r.driverId, d.id)).map((r) => (rt && r.routeName) || (otr && r.destination && `${r.origin} to ${r.destination}`) || r.vehicleName || r.routeName || "Run")]);
    const worked = (day) => paySheet.some((r) => r.type === "day" && r.date === day && eq(r.driverId, d.id));
    const owes = owesOf(d.id), claims = damageClaims.filter((c) => crewIds(c).includes(String(d.id)));
    const tel = (d.phone || "").replace(/[^\d+]/g, "");
    return (
      <>
        <Hero back={<div className="row"><button onClick={() => go("people")}>‹ People</button><button onClick={() => setOpen({ form: "person", id: d.id })}>Edit</button></div>} title={d.name} sub={`${jobOf(d)}, ${payText(d)}${d.status === "terminated" ? ", no longer works here" : ""}`} />
        <div className="wrap">{tel ? <a className="btn main" href={`tel:${tel}`}>Call {d.phone}</a> : <button onClick={() => setOpen({ form: "person", id: d.id })}>Add a phone number</button>}{!locked("payroll") && <button onClick={() => setOpen({ form: "advance", person: d.id })}>Give an advance</button>}</div>
        <div className="two">
          <section className="stack"><h2>Last 7 days</h2><ul className="li">{week.map(([day, on]) => <li key={day}><div className="in"><span>{near(day)}</span><span className={on.length || worked(day) ? "" : "dim"}>{on.length ? on.join(", ") : worked(day) ? "Worked" : "Off"}</span></div></li>)}</ul></section>
          <section className="stack">
            <h2>Papers</h2><Papers list={personPapers(d)} onPick={(x) => setOpen({ form: "date", person: d.id, ...x })} />
            {owes.length > 0 && <><h2>Owes</h2><ul className="li">{owes.map(({ debt, left }) => <li key={debt.id}><button onClick={() => go("payroll")}><span><strong>{debt.kind === "advance" ? "Advance" : "Damage"}</strong><span className="dim">{[debt.note, debt.weekly && `${$(debt.weekly)} a week`].filter(Boolean).join(", ")}</span></span><span className="num r r24">{fromCents(left)}</span></button></li>)}</ul></>}
            {claims.length > 0 && <><h2>Damages</h2><ul className="li">{claims.map((c) => <Claim key={c.id} c={c} />)}</ul></>}
            {p.isRoleOwner() && !locked("users") && jobOf(d) !== "Owner" && <LoginCard key={d.id} d={d} orgId={p.organization.id} authedFetch={p.authedFetch} say={say} openLogins={() => go("users")}
              saveEmail={(email) => { if (email !== d.email) change({ drivers: (x) => x.map((y) => (y.id === d.id ? { ...y, email } : y)) }); }} />}
          </section>
        </div>
      </>
    );
  };

  // ── Trucks ──
  const addTruck = () => {
    const limit = isOwner ? Infinity : TRUCK_LIMITS[currentTier] ?? Infinity;
    if (trucks.length >= limit) return say(`Your plan includes ${limit} ${vans(limit === 1 ? "truck" : "trucks")}. Upgrade in Settings to add more.`);
    setOpen({ form: "truck" });
  };
  const truckText = (t) => [t.nickname && `“${t.nickname}”`, t.year, t.make, t.plate].filter(Boolean).join(" ");
  const Trucks = () => {
    const look = trucks.filter((t) => service(t).soon || truckPapers(t).some((x) => due(x.date).soon)).length;
    const month = (r) => r.date && daysUntil(r.date) <= 0 && daysUntil(r.date) > -30;
    const costs = [...fuelLog.filter(month).map((f) => f.totalCost), ...maintenance.filter(month).map((m) => m.cost)].reduce((n, x) => n + amount(x), 0);
    return (<>
      <Hero title={vans("Trucks")} side={<button onClick={addTruck}>{vans("Add a truck")}</button>} small big={!trucks.length ? null : look ? `${look} ${look === 1 ? "needs" : "need"} a look` : "All in good shape"}
        sub={trucks.length > 0 && (costs > 0 ? `${$(costs)} on fuel and repairs in the last 30 days` : vans(`${trucks.length} ${trucks.length === 1 ? "truck" : "trucks"}`))} />
      {!trucks.length && <p className="dim">{vans("No trucks yet.")} Add one to track its miles, papers and costs.</p>}
      <div className="grid">{trucks.map((t) => {
        const s = service(t), soon = truckPapers(t).filter((x) => due(x.date).soon);
        return (
          <article key={t.id} className="card">
            <button className="open" aria-label={`Open ${t.name}`} onClick={() => go("trucks", String(t.id))}>
              <span className="sx-scene"><TruckPicture kind={truckKind} /></span>
              <span className="row"><span><strong>{t.name}</strong><span className="dim">{truckText(t)}</span></span><span className="num r24">{s.now != null ? `${miles(s.now)} mi` : ""}</span></span>
              <Meter s={s} /><span className={s.soon ? "warn" : "dim"}>{s.text}</span>
              <span className="wrap">{soon.map((x) => <Warn key={x.k} tone={due(x.date).tone}>{x.label}: {due(x.date).text.replace(/^E/, "e")}</Warn>)}{!soon.length && truckPapers(t).every((x) => x.date) && <Warn tone="ok">Papers are good</Warn>}</span>
            </button>
            <button onClick={() => setOpen({ form: "miles", id: t.id })}>{s.now != null ? "Update miles" : "Add miles"}</button>
          </article>
        );
      })}</div>
    </>);
  };
  const Truck = ({ t }) => {
    const s = service(t);
    const list = [...fuelLog.filter((f) => f.truckName === t.name).map(fuelRow), ...maintenance.filter((m) => m.truckName === t.name).map(repairRow)].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const sum = (kind) => list.filter((x) => x.kind === kind && x.date && daysUntil(x.date) > -30).reduce((n, x) => n + x.amount, 0);
    return (
      <>
        <Hero back={<div className="row"><button onClick={() => go("trucks")}>‹ {vans("Trucks")}</button><button onClick={() => setOpen({ form: "truck", id: t.id })}>Edit</button></div>} title={t.name} sub={truckText(t)} />
        <div className="wrap"><button className="main" onClick={() => setOpen({ form: "fuel", truck: t.name })}>Log fuel</button><button onClick={() => setOpen({ form: "repair", truck: t.name })}>Log a repair</button><button onClick={() => setOpen({ form: "miles", id: t.id })}>Update miles</button></div>
        <div className="two">
          <section className="stack">
            <button className="card" onClick={() => setOpen({ form: "miles", id: t.id })}><span className="row"><span>Miles</span><span className="num">{s.now != null ? miles(s.now) : "Add"}</span></span><Meter s={s} /><span className={s.soon ? "warn" : "dim"}>{s.left > 0 ? `Next service at ${miles(s.at)}, ${miles(s.left)} miles to go` : s.text}</span></button>
            <h2>Fuel and repairs</h2><p className="dim">{$(sum("fuel") + sum("repair"))} in the last 30 days: {$(sum("fuel"))} fuel, {$(sum("repair"))} repairs</p>
            <Entries list={list.slice(0, 40)} empty="Nothing logged yet" />{list.length > 40 && <button onClick={() => go("fleet")}>See older entries</button>}
          </section>
          <section className="stack"><h2>Papers</h2><Papers list={truckPapers(t)} onPick={(x) => setOpen({ form: "date", truck: t.id, ...x })} /></section>
        </div>
      </>
    );
  };

  // ── Money ──
  const Money = () => {
    const recent = (r) => r.date && daysUntil(r.date) <= 0 && daysUntil(r.date) > -range;
    const ins = revenue.filter(recent), outs = expenses.filter(recent);
    const add = (list) => list.reduce((s, r) => s + amount(r.amount), 0);
    const kind = (c) => (c === "driver_pay" ? "Pay" : c === "fuel" ? "Fuel" : ["maintenance", "repairs", "tires"].includes(c) ? "Repairs" : "Other");
    const cats = ["Pay", "Fuel", "Repairs", "Other"].map((k) => [k, add(outs.filter((e) => kind(e.category) === k))]).sort((a, b) => b[1] - a[1]);
    const came = add(ins), went = add(outs), net = came - went;
    const list = [...(show === "out" ? [] : ins.map(inRow)), ...(show === "in" ? [] : outs.map(outRow))].sort((a, b) => b.date.localeCompare(a.date));
    const bars = moneyBars(ins, outs, range, today), on = bar ?? bars.length - 1;
    const waiting = invoices.filter((i) => ["open", "partial"].includes(i.status));
    return (
      <>
        <Hero title="Money" big={fromCents(Math.round(net) * 100)} sub={`${net < 0 ? "Short" : "Left over"} in the last ${range === 365 ? "year" : `${range} days`}`}>
          <div className="seg">{[[7, "7 days"], [30, "30 days"], [365, "Year"]].map(([n, text]) => <button key={n} aria-pressed={range === n} onClick={() => { setRange(n); setBar(null); }}>{text}</button>)}</div>
          {came + went > 0 && <div className="after"><Bars bars={bars} on={on} onPick={setBar} /><p>{bars[on].name}: {fromCents(bars[on].in)} came in, {fromCents(bars[on].out)} went out</p></div>}
        </Hero>
        <div className="two">
          <section className="stack">
            <Tiles tiles={[{ label: <><i className="sx-dot in" />Came in</>, key: "in", value: $(came) }, { label: <><i className="sx-dot" />Went out</>, key: "out", value: $(went) }]} />
            {special?.MoneyCard()}
            {went > 0 && <div className="card"><h2>Where it went</h2><div className="bars">{cats.flatMap(([k, n]) => [<span key={k}>{k}</span>, <div key={k + 1} className="meter"><i style={{ width: `${(n / cats[0][1]) * 100}%` }} /></div>, <span className="num r24" key={k + 2}>{$(n)}</span>])}</div></div>}
            {!locked("payroll") && <button onClick={() => go("payroll")}>Open the weekly pay sheet</button>}
            {waiting.length > 0 && !otr && !locked("invoices") && <button onClick={() => go("invoices")}>{waiting.length} unpaid {waiting.length === 1 ? "invoice" : "invoices"}, {$(add(waiting))}</button>}
          </section>
          <section className="stack">
            <div className="acts"><button className="main" onClick={() => setOpen({ form: "in" })}>Money in</button><button onClick={() => setOpen({ form: "out" })}>Money out</button></div>
            <div className="seg">{[["all", "All"], ["in", "In"], ["out", "Out"]].map(([k, text]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{text}</button>)}</div>
            <Entries list={list.slice(0, 60)} empty="Nothing in these days yet" />{list.length > 60 && <button onClick={() => go("finance")}>See everything</button>}
          </section>
        </div>
      </>
    );
  };

  // ── Damages ──
  const Damages = () => {
    const now = damageClaims.filter(isOpen), past = damageClaims.filter((c) => !isOpen(c));
    return (
      <>
        <Hero title="Damages" side={<button className="main" onClick={() => setOpen({ form: "damage" })}>Report damage</button>} big={now.length ? $(now.reduce((s, c) => s + (claimCost(c) || 0), 0)) : null} sub={now.length ? `${now.length} not settled` : "Nothing open"} />
        {now.length > 0 && <ul className="li">{now.map((c) => <Claim key={c.id} c={c} />)}</ul>}
        {past.length > 0 && <><h2>Settled</h2><ul className="li">{past.map((c) => <Claim key={c.id} c={c} />)}</ul></>}
      </>
    );
  };

  // ── More ──
  const More = () => (
    <>
      <Hero title="More"><LanguageSwitch user={p.user} /></Hero>
      <div className="grid">{(otr ? MORE_OTR : us ? MORE_USPS : az ? MORE_AMAZON : fx ? MORE_FEDEX : MORE).map(([title, list]) => (
        <section className="stack" key={title}><h2>{title}</h2><div className="sx-menu">{list.filter(([id]) => !p.hidden(id)).map(([id, name, text]) => (
          <button className="card" key={id} onClick={() => (locked(id) ? p.onLocked(id) : go(id))}><span className="sx-ic"><Icon name={MORE_ICONS[id] || "paper"} /></span><span><strong>{name}</strong><span className="dim">{locked(id) ? "Not in your plan yet" : text}</span></span></button>
        ))}</div></section>
      ))}</div>
      <div className="wrap"><button className="sx-phone" onClick={() => p.setTour(true)}>Show me around</button>{p.onSwitchType && <button onClick={p.onSwitchType}>Switch business type</button>}<button onClick={() => p.signOut()}>Sign out</button></div>
    </>
  );

  // ── Panels ──
  const Forms = () => {
    const o = open;
    const truckBy = (id) => trucks.find((t) => eq(t.id, id));
    const missing = <Sheet title="This was removed" onClose={close}><p>Someone deleted this while you had it open.</p></Sheet>;
    const Day = ({ value }) => <Text name="date" label="Day" type="date" value={value || today} />;
    const Remove = ({ children: text, onClick }) => <button type="button" onClick={() => { close(); onClick(); }}>{text}</button>;
    // Miles typed with fuel or a repair only move the truck forward. "Update miles" can also correct a mistake.
    const bump = (name, n) => (c) => ({ ...c, trucks: c.trucks.map((t) => (t.name === name && n > (truckMiles(t, logs) ?? -1) ? { ...t, miles: n } : t)) });

    const own = special?.form();
    if (own) return own;
    if (o.form === "add") return (
      <Sheet title="What do you want to add?" onClose={close}><div className="pick">{[...(otr ? [["check a load", "Check a load", "load"], ["load", "Book a load", "add", "loads"]] : []), ...(rt ? [us ? ["extra", "Extra trip", "route", "dispatch"] : ["route", "Route", "route", "dispatch"]] : []), ["fuel", "Fuel", "fuel"], ["repair", "Repair", "repair"], ["damage", "Damage", "damage", "damages"], ["advance", "Advance", "advance", "payroll"], ["in", "Money in", "in"], ["out", "Other cost", "out"]].filter(([form, , , page]) => (form === "damage" ? hasDamages : !page || !locked(page))).map(([form, text, icon]) => <button key={form} type="button" onClick={() => { if (form !== "check a load") return setOpen({ form }); close(); go("calc"); }}><Icon name={icon} />{text}</button>)}</div></Sheet>
    );
    if (o.form === "crew") {
      const t = truckBy(o.id); if (!t) return missing;
      const on = runOf(dispatches, D, t.name).rows.map((r) => String(r.driverId));
      const where = (d) => trucks.find((x) => x.name !== t.name && runOf(dispatches, D, x.name).rows.some((r) => eq(r.driverId, d.id)));
      const list = drivers.filter((d) => d.status === "active" || on.includes(String(d.id)));
      return <Sheet title={`Who is on ${t.name}?`} onClose={close} onSave={(f) => { const ids = f.all("crew"); changeRuns((x) => setCrew(x, D, t.name, list.filter((d) => ids.includes(String(d.id)))), ""); }}>
        <Choice name="crew" many value={on} label="Tap everyone on this truck. Picking someone from another truck moves them here." options={list.map((d) => [d.id, d.name, where(d) ? `On ${where(d).name}` : jobOf(d)])} />
      </Sheet>;
    }
    if (o.form === "stops") {
      const t = truckBy(o.id); if (!t) return missing;
      return <Sheet title={`Stops for ${t.name}`} onClose={close} onSave={(f) => { const n = f.num("stops"); if (n == null || !(n >= 0) || n % 1) return "Enter a whole number, such as 12."; changeRuns((x) => setRun(x, D, t.name, { stops: n }), "", { only: paidOnStops }); }}><Text name="stops" label="How many stops" inputMode="numeric" value={o.stops || ""} /></Sheet>;
    }
    if (o.form === "fuel" || o.form === "repair") {
      const fuel = o.form === "fuel", log = fuel ? "fuelLog" : "maintenance", src = fuel ? "fuel_log" : "maintenance_log", costKey = fuel ? "totalCost" : "cost";
      const old = o.id != null && p.savedState[log].find((x) => eq(x.id, o.id));
      if (o.id != null && !old) return missing;
      if (!trucks.length && !old) return <Sheet title={vans("Add a truck first")} onClose={close}><p>Fuel and repairs are saved under a {vans("truck")}.</p><button type="button" className="main" onClick={() => setOpen({ form: "truck" })}>Add a truck</button></Sheet>;
      const list = trucks.map((t) => t.name); if (old && !list.includes(old.truckName)) list.push(old.truckName);
      const linked = (e) => old && isLinkedExpense(e, src, old, old[costKey]);
      return <Sheet key={o.form} title={old ? (fuel ? "Edit fuel" : "Edit repair") : fuel ? "Fuel" : "Repair or service"} onClose={close} onSave={(f) => {
        const truckName = f.get("truck"), n = f.num("amount"), date = f.get("date"), what = f.get("what"), gal = f.num("gallons"), mi = f.num("miles");
        if (!truckName) return vans("Pick a truck.");
        if (!fuel && !what) return "Say what was done, such as oil change.";
        if (n == null ? fuel : !(n >= 0) || (fuel && n === 0)) return "Enter the amount, such as 120.";
        if (!date) return "Pick the day.";
        if (Number.isNaN(gal)) return "Enter gallons as a number, or leave it empty.";
        if (Number.isNaN(mi)) return "Enter miles as a number, or leave it empty.";
        const id = old ? old.id : newId(), cost = n ?? "", m = mi == null ? "" : Math.round(mi);
        const row = fuel
          ? { cardType: "company", notes: "", ...old, id, truckName, date, totalCost: cost, gallons: gal ?? "", pricePerGallon: gal > 0 ? (n / gal).toFixed(3) : "", odometer: m, state: f.get("state").toUpperCase() }
          : { notes: "", nextDueMiles: "", ...old, id, truckName, date, type: what, cost, mileage: m };
        const expense = (was) => ({ id: newId(), category: fuel ? "fuel" : "maintenance", ...was, date, amount: cost, vehicle: truckName, source: src, sourceId: id, description: fuel ? `Fuel — ${truckName}${gal ? ` (${gal} gal)` : ""}${row.state ? ` · ${row.state}` : ""}` : `Maintenance — ${truckName} · ${what}` });
        const was = expenses.find(linked), next = expense(was);
        change({
          [log]: (x) => (old ? x.map((y) => (y.id === id ? row : y)) : [row, ...x]),
          expenses: (x) => { const rest = was ? x.filter((e) => e.id !== was.id) : x; return amount(cost) > 0 ? (was ? x.map((e) => (e.id === was.id ? next : e)) : [next, ...rest]) : rest; },
          ...(mi != null && { compliance: bump(truckName, m) }),
        }, `${fuel ? "Fuel" : "Repair"} saved${n ? `, ${$(n)}` : ""}`);
      }}>
        <Choice name="truck" label={vans("Truck")} value={[old ? old.truckName : o.truck]} options={list.map((t) => [t, t])} />
        {!fuel && <Text name="what" label="What was done" maxLength={80} value={old?.type} />}
        <Num name="amount" label={fuel ? "Total paid" : "Cost"} value={old?.[costKey]} />
        <Day value={old?.date} />
        <details><summary>More details, if you have them</summary>
          {fuel && <Num name="gallons" label="Gallons" value={old?.gallons} />}
          <Num name="miles" label={vans("Miles on the truck")} value={fuel ? old?.odometer : old?.mileage} />
          {fuel && <Text name="state" label="State, if you file fuel tax (IFTA)" maxLength={2} value={old?.state} />}
        </details>
        {old && <Remove onClick={() => { const gone = expenses.filter(linked).map((e) => e.id); change({ [log]: (x) => x.filter((y) => y.id !== old.id), expenses: (x) => x.filter((e) => !gone.includes(e.id)) }, "Deleted"); }}>Delete</Remove>}
      </Sheet>;
    }
    if (o.form === "in" || o.form === "out") {
      const inn = o.form === "in", log = inn ? "revenue" : "expenses";
      const old = o.id != null && p.savedState[log].find((x) => eq(x.id, o.id));
      if (o.id != null && !old) return missing;
      const kinds = old && !OUT_KINDS.some(([k]) => k === old.category) ? [[old.category || "other", cap((old.category || "other").replace(/_/g, " "))], ...OUT_KINDS] : OUT_KINDS;
      return <Sheet key={o.form} title={`${old ? "Edit " : ""}${inn ? "money in" : "money out"}`.replace(/^./, (c) => c.toUpperCase())} onClose={close} onSave={(f) => {
        const n = f.num("amount"), description = f.get("what"), date = f.get("date");
        if (!(n > 0)) return "Enter the amount, such as 120.";
        if (!description) return "Add a word or two, so you know what it was.";
        if (!date) return "Pick the day.";
        const row = { vehicle: "", ...old, id: old ? old.id : newId(), date, amount: n, description, ...(!inn && { category: f.get("kind") || "other" }) };
        change({ [log]: (x) => (old ? x.map((y) => (y.id === row.id ? row : y)) : [row, ...x]) }, `Saved, ${$(n)}`);
      }}>
        <Num name="amount" label="Amount" value={old?.amount} />
        <Text name="what" label={inn ? "Who paid you" : "What for"} maxLength={80} value={old?.description} />
        {!inn && <Choice name="kind" label="Kind" value={[old?.category || "other"]} options={kinds} />}
        <Day value={old?.date} />
        {old && <Remove onClick={() => change({ [log]: (x) => x.filter((y) => y.id !== old.id) }, "Deleted")}>Delete</Remove>}
      </Sheet>;
    }
    if (o.form === "advance") return !working.length ? <Sheet title="Add a person first" onClose={close}><button type="button" className="main" onClick={() => setOpen({ form: "person" })}>Add a person</button></Sheet> : (
      <Sheet title="Give an advance" onClose={close} onSave={(f) => {
        const d = person(f.get("who")), n = f.num("amount"), w = f.num("weekly");
        if (!d) return "Pick a person.";
        if (!(n > 0)) return "Enter the amount, such as 100.";
        if (w != null && !(w > 0)) return "Enter how much to take off each week, or leave it empty.";
        const weekly = Math.min(w ?? n, n);
        change({ paySheet: (s) => [...s, { id: `debt-${d.id}-${newId()}`, type: "debt", kind: "advance", driverId: d.id, name: d.name, date: today, amount: n, weekly, note: f.get("note") }] }, `${d.name}: ${$(n)} advance added to the pay sheet`);
      }}>
        <Choice name="who" label="Who" value={[o.person]} options={drivers.filter((d) => d.status === "active" || eq(d.id, o.person)).map((d) => [d.id, d.name])} />
        <Num name="amount" label="Amount" />
        <Num name="weekly" label="Take off their pay each week (empty means all at once)" />
        <Text name="note" label="Note (optional)" maxLength={80} />
        <p className="dim">This only keeps track of it. Send the money yourself.</p>
      </Sheet>
    );
    if (o.form === "date") {
      const who = o.person != null ? person(o.person) : truckBy(o.truck); if (!who) return missing;
      return <Sheet title={`${who.name}, ${o.label.toLowerCase()}`} onClose={close} onSave={(f) => {
        const date = f.get("date"); if (!date && !o.date) return "Pick the date printed on it.";
        change({ compliance: (c) => (o.person != null ? setPapers(c, who, { [o.k]: date }) : { ...c, trucks: c.trucks.map((t) => (t.id === who.id ? { ...t, [o.k]: date } : t)) }) }, date ? "Date saved" : "Date removed");
      }}><Text name="date" label={["mvrDue", "drugTest", "annualReview"].includes(o.k) ? "Due on" : "Expires on"} type="date" value={o.date} /></Sheet>;
    }
    if (o.form === "miles") { const t = truckBy(o.id); return t ? <MilesForm t={t} s={service(t)} onClose={close} onSave={(n, at) => change({
      compliance: (c) => ({ ...c, trucks: c.trucks.map((x) => (x.id === t.id ? { ...x, miles: n, ...(at !== undefined && { nextService: at }) } : x)) }),
      odometer: (x) => { const id = `odo-${t.id}-${today}`; return [{ id, truckName: t.name, date: today, reading: n, state: "", notes: "" }, ...x.filter((r) => r.id !== id)]; },
    }, "Miles saved")} /> : missing; }
    if (o.form === "person") {
      const d = o.id != null ? person(o.id) : null; if (o.id != null && !d) return missing;
      return <PersonForm az={az} us={us} otr={otr} byStops={byStops} d={d} name={o.name} payText={payText} onClose={close} onSave={(own) => {
        if (drivers.some((x) => !eq(x.id, d?.id) && x.name.trim().toLowerCase() === own.name.toLowerCase())) return "Someone already has this name. Add a last name or an initial.";
        if (d) change({ drivers: (x) => x.map((y) => (y.id === d.id ? { ...y, ...own } : y)), ...(papersOf(d, compliance.drivers) && { compliance: (c) => setPapers(c, { ...d, name: own.name }, {}) }) }, "Saved");
        else change({ drivers: (x) => [...x, { id: newId(), route: "", ytdPay: "", hireDate: "", status: "active", incidents: [], scores: [], ...own }].filter((y, i, all) => all.findIndex((z) => z.name === y.name && z.id === y.id) === i) }, `${own.name} added`);
      }}>
        {d && (d.status === "active"
          ? <Remove onClick={() => change({ drivers: (x) => x.map((y) => (y.id === d.id ? { ...y, status: "terminated" } : y)) }, `${d.name} is off the list. Past pay is kept.`)}>No longer works here</Remove>
          : <Remove onClick={() => change({ drivers: (x) => x.map((y) => (y.id === d.id ? { ...y, status: "active" } : y)) }, `${d.name} is back on the list`)}>Put back to work</Remove>)}
      </PersonForm>;
    }
    if (o.form === "truck") {
      const t = o.id != null ? truckBy(o.id) : null; if (o.id != null && !t) return missing;
      return <Sheet key="truck" title={vans(t ? "Edit truck" : "Add a truck")} onClose={close} onSave={(f) => {
        const name = f.get("name"), mi = f.num("miles"), at = f.num("service");
        if (!name) return vans("Enter a name, such as Truck 5.");
        if (trucks.some((x) => x.id !== t?.id && x.name.trim().toLowerCase() === name.toLowerCase())) return vans("Another truck already has this name.");
        if (Number.isNaN(mi) || Number.isNaN(at)) return "Enter miles as a number, or leave it empty.";
        const own = { name, year: f.get("year"), make: f.get("make"), plate: f.get("plate"), vin: f.get("vin"), ...(!t && mi != null && { miles: Math.round(mi) }), ...(at != null ? { nextService: Math.round(at) } : {}) };
        if (!t) return void change({ compliance: (c) => ({ ...c, trucks: [...c.trucks, { nickname: "", dotInspection: "", ifta: "", irp: "", registration: "", insuranceExpiry: "", ...own, id: newId() }] }) }, `${name} added`);
        const to = (field) => (x) => renameIn(x, field, t.name, name);
        change({
          compliance: (c) => ({ ...c, trucks: c.trucks.map((x) => (x.id === t.id ? { ...x, ...own } : x)) }),
          ...(name !== t.name && { fuelLog: to("truckName"), maintenance: to("truckName"), odometer: to("truckName"), tires: to("truckName"), expenses: to("vehicle"), revenue: to("vehicle"), routes: to("vehicle"), dispatches: to("vehicleName"), damageClaims: to("truckName") }),
        }, "Saved");
      }}>
        <Text name="name" label="Name or number" maxLength={40} value={t?.name} />
        <Text name="year" label="Year" inputMode="numeric" maxLength={4} value={t?.year} />
        <Text name="make" label="Make and model" maxLength={60} value={t?.make} />
        {!t && <Num name="miles" label="Miles now" />}
        <Num name="service" label="Next service at (miles)" value={t ? nextService(t, maintenance) : ""} />
        <details><summary>Plate and VIN</summary><Text name="plate" label="Plate" value={t?.plate} /><Text name="vin" label="VIN" value={t?.vin} /></details>
        {t && <Remove onClick={() => { change({ compliance: (c) => ({ ...c, trucks: c.trucks.filter((x) => x.id !== t.id) }) }, `${t.name} removed. Its past costs are kept.`); go("trucks"); }}>{vans("Remove this truck")}</Remove>}
      </Sheet>;
    }
    if (o.form === "damage") {
      const old = o.id != null && damageClaims.find((c) => eq(c.id, o.id)); if (o.id != null && !old) return missing;
      const t = o.truck != null && truckBy(o.truck);
      const crew = old ? crewIds(old) : t ? runOf(dispatches, D, t.name).rows.map((r) => String(r.driverId)) : [];
      return <Sheet key={`damage${o.id}`} title={old ? "Edit damage" : "Report damage"} onClose={close} onSave={async (f) => {
        const what = f.get("what"), n = f.num("amount"), date = f.get("date"), ids = f.all("who"), file = f.file("photo");
        if (!what) return "Say what was damaged.";
        if (Number.isNaN(n)) return "Enter the amount as a number, or leave it empty.";
        if (!date) return "Pick the day under more details.";
        let photoId = old?.photoId ?? null, doc = null;
        if (file) {
          let url;
          try { url = await shrink(file); } catch { return "That photo could not be read. Try a JPG or PNG."; }
          const id = newId();
          if (!await p.saveFile(id, url)) return "The photo did not upload. Check your connection and try again.";
          photoId = id;
          doc = { id, name: `Damage photo, ${what}`, type: "Other", date, linkedTo: ids.map((i) => person(i)?.name).filter(Boolean).join(", "), notes: "", fileName: "damage.jpg", fileSize: Math.round(url.length * 0.75), hasFile: true, createdDate: today };
        }
        const row = { deliveryType: "Other", damageDescription: "", claimAmount: "", resolution: "", notes: "", claimStatus: "Open", truckName: t ? t.name : "", ...old, id: old ? old.id : newId(), date, itemDescription: what, estimatedValue: n ?? "", crewIds: ids, driverId: ids[0] || "", driverName: ids.length ? person(ids[0])?.name || "" : "", customerAddress: f.get("order"), photoId };
        change({ damageClaims: (x) => (old ? x.map((c) => (c.id === row.id ? row : c)) : [row, ...x]), ...(doc && { documents: (x) => [doc, ...x] }) }, doc ? "" : "Damage saved");
        if (doc) say("Damage and photo saved");
      }}>
        {t && <p className="dim">{t.name}, {near(D).toLowerCase().replace(/^\w{3},.*/, near(D))}. The crew is filled in.</p>}
        <Text name="what" label="What was damaged" maxLength={100} placeholder="Fridge door, customer wall" value={old ? old.itemDescription || old.damageDescription : ""} />
        {drivers.length > 0 && <Choice name="who" many label="Who was there" value={crew} options={drivers.filter((d) => d.status === "active" || crew.includes(String(d.id))).map((d) => [d.id, d.name])} />}
        <Num name="amount" label="Amount (leave empty if you don’t know yet)" value={old?.estimatedValue} />
        <label className="f">{old?.photoId ? "Replace the photo" : "Photo"}<input type="file" name="photo" accept="image/*" /></label>
        <details><summary>More details, if you have them</summary><Day value={old ? old.date : D > today ? today : D} /><Text name="order" label="Order number or address" maxLength={120} value={old?.customerAddress} /></details>
        {old && <Remove onClick={() => change({ damageClaims: (x) => x.filter((c) => c.id !== old.id) }, "Deleted")}>Delete</Remove>}
      </Sheet>;
    }
    if (o.form === "settle") {
      const c = damageClaims.find((x) => eq(x.id, o.id)); if (!c) return missing;
      return <SettleForm c={c} cost={claimCost(c)} people={crewIds(c).map(person).filter(Boolean)} canPay={!locked("payroll")} getFile={p.getFile} onClose={close} onEdit={() => setOpen({ form: "damage", id: c.id })} onSave={({ n, who, weekly }) => {
        const d = who !== "co" && who !== "none" && person(who), name = c.itemDescription || c.damageDescription || "damage";
        const debtId = d && `debt-${d.id}-${c.id}`, expenseId = `damage-${c.id}`;
        const resolution = d ? `${d.name} pays it back` : who === "co" ? "The company paid" : "No cost to us";
        change({
          damageClaims: (x) => x.map((y) => (y.id === c.id ? { ...y, claimStatus: "Resolved", claimAmount: who === "none" ? 0 : n, resolution, settledDate: today, debtId: debtId || null } : y)),
          ...(d && { paySheet: (s) => [...s.filter((r) => r.id !== debtId), { id: debtId, type: "debt", kind: "damages", driverId: d.id, name: d.name, date: today, amount: n, weekly: Math.min(weekly ?? n, n), note: name }] }),
          ...(who === "co" && { expenses: (x) => [{ id: expenseId, date: today, category: "other", amount: n, description: `Damage: ${name}`, vehicle: c.truckName || "", source: "damage_claim", sourceId: c.id }, ...x.filter((e) => e.id !== expenseId)] }),
        }, d ? `Settled. It is on ${d.name}’s pay sheet.` : who === "co" ? "Settled, and added to money out" : "Settled");
      }} />;
    }
    if (o.form === "settled") {
      const c = damageClaims.find((x) => eq(x.id, o.id)); if (!c) return missing;
      const taken = c.debtId && paySheet.some((r) => r.debtId === c.debtId);
      const cost = claimCost(c);
      return <Sheet title={c.itemDescription || "Damage"} save="Open it again" onClose={close} onSave={taken ? null : () => change({
        damageClaims: (x) => x.map((y) => (y.id === c.id ? { ...y, claimStatus: "Open", resolution: "", claimAmount: "", debtId: null, estimatedValue: y.estimatedValue === "" && cost ? cost : y.estimatedValue } : y)),
        paySheet: (s) => s.filter((r) => !c.debtId || r.id !== c.debtId), expenses: (x) => x.filter((e) => !(e.source === "damage_claim" && eq(e.sourceId, c.id))),
      }, "Open again")}>
        <p>{[cost != null && $(cost), c.claimStatus === "Denied" ? "Denied" : c.resolution].filter(Boolean).join(". ")}</p>
        {crewNames(c).length > 0 && <p className="dim">{near(c.date)}, {names(crewNames(c))}</p>}
        <Photo id={c.photoId} getFile={p.getFile} />
        {taken && <p className="dim">Some of this already came off their pay, so change it on the pay sheet.</p>}
      </Sheet>;
    }
    return null;
  };

  const special = !rt && !otr ? null : (otr ? loadPages : routePages)({ p, D, today, drivers, working, trucks, eq, names, near, fmt, go, locked, open, setOpen, close, say, change, changeRuns, doneText, newId, dayBar, Top, Numbers, truckKind, Setup, mustSetup, Attention, Locked, addTruck, paidOnStops, Photo, shrink });
  const page = SIMPLE_PAGES[screen];
  const tab = screen === "calc" ? "loads" : otr && screen === "people" ? "more" : screen === "check" ? "money" : screen === "damages" || screen === "score" || screen === "late" || !page ? "more" : screen;
  const body = () => {
    if (screen === "dashboard") return special ? special.Today() : Today();
    if (screen === "check") return special ? special.Check() : Money();
    if (otr && screen === "loads") return special.Loads();
    if (otr && screen === "calc") return special.Calc();
    if (screen === "score" && az) return special.Score();
    if (screen === "late" && us) return special.Late();
    if (screen === "people") { const d = subScreen && person(subScreen); return d ? Person({ d }) : People(); }
    if (screen === "trucks") { const t = subScreen && trucks.find((x) => eq(x.id, subScreen)); return t ? Truck({ t }) : Trucks(); }
    if (screen === "money") return Money();
    if (screen === "damages") return Damages();
    return More();
  };
  // Pages and panels are called as functions, not used as components: they are re-created on every
  // render, and as components React would rebuild them (and drop what was typed) each time.
  return (
    <div className={`sx-shell ${fx ? "sx-fedex" : az ? "sx-amazon" : us ? "sx-usps" : ""}`}>
      {page && !locked(screen) ? <main className="sx sx-page">{body()}</main> : (
        <>
          <div className="sx"><div className="sx-back"><button onClick={() => go("more")}>‹ More</button><h1>{SIMPLE_NAMES[screen] || ""}</h1></div></div>
          <div className="sx-old">{children}</div>
        </>
      )}
      <div className="sx">
        <nav className="sx-nav" aria-label="Pages">
          <div className="sx-brand"><strong className="num r24">ContractorOS</strong><p className="dim">{settings.companyName}</p></div>
          {(otr ? TABS_OTR : TABS).map(([id, text, icon]) => <button key={id} data-tour={id} aria-current={tab === id ? "page" : undefined} onClick={() => { if (id === "dashboard") setPicked(null); go(id); }}><Icon name={icon} />{vans(text)}</button>)}
        </nav>
        {page && !locked(screen) && <button className="main sx-add" data-tour="add" onClick={() => setOpen({ form: "add" })}><Icon name="add" />Add</button>}
        {toast && <div className="sx-toast" role="status"><span>{toast.text}</span>{toast.undo && <button onClick={() => { toast.undo(); setToast(null); }}>Undo</button>}</div>}
        {open && Forms()}
        {p.tour && <PhoneTour steps={tourSteps({ segment: p.segment, locked, vans, nextStep: showSetup && nextStep, empty: mustSetup })} go={go} onClose={(start) => { p.setTour(false); if (start && nextStep) openStep(nextStep); }} onNoMenu={() => p.setTour(false, false)} />}
        {kept.length > 0 && <KeptPay rows={kept} near={near} onClose={() => setKept([])} onRemove={(ids) => change({ paySheet: (s) => s.filter((r) => !ids.includes(r.id)) }, "Removed from the pay sheet")} />}
      </div>
    </div>
  );
}

function PersonForm({ az, us, otr, byStops, d, name, payText, onSave, onClose, children }) {
  const known = !d || d.payType === "per_day" || (byStops && d.payType === "per_stop") || (otr && d.payType === "per_mile");
  const plan = !known || !d ? { kind: "day" } : otr && d.payType === "per_mile" ? { kind: "mile" } : otr && !(amount(d.payRate) > 0) ? { kind: "none" } : planOf(d, byStops);
  const was = d && !known ? "keep" : plan.kind;
  const [pay, setPay] = useState(was);
  return (
    <Sheet title={d ? "Edit person" : "Add a person"} onClose={onClose} onSave={(f) => {
      const own = { name: f.get("name"), job: f.get("job"), phone: f.get("phone") };
      if (!own.name) return "Enter a name.";
      if (pay === "keep") return onSave(own);
      if (pay === "none") return onSave({ ...own, payType: "per_day", payRate: "", bonusRate: "", bonusAfter: "" });
      const n = pay === "stop" || pay === "mile" ? f.rate("rate") : f.num("rate");
      if (!(n > 0)) return pay === "mile" ? "Enter the pay for a mile, such as 0.60." : pay === "stop" ? "Enter the pay for each stop, such as 1.75." : "Enter the pay for a day, such as 180.";
      const extra = f.rate("extra"), after = f.num("after") ?? 0;
      if (pay === "extra" && !(extra > 0)) return "Enter the pay for each extra stop, such as 1.";
      if (pay === "extra" && !(after >= 0 && after % 1 === 0)) return "Enter how many stops the day rate covers, such as 100.";
      const more = pay === "extra" ? { bonusRate: extra, bonusAfter: after } : plan.kind === "extra" ? { bonusRate: "", bonusAfter: "" } : {};
      return onSave({ ...own, payType: pay === "mile" ? "per_mile" : pay === "stop" ? "per_stop" : "per_day", payRate: String(n), ...more });
    }}>
      <Text name="name" label="Name" maxLength={60} value={d?.name || name} />
      <Choice name="job" label="Job" value={[d ? jobOf(d) : "Driver"]} options={(otr ? ["Owner", "Driver", "Backup driver"].concat(d && jobOf(d) === "Helper" ? "Helper" : []) : az ? ["Driver", STANDBY, "Dispatcher"].concat(d && jobOf(d) === "Helper" ? "Helper" : []) : us ? ["Driver", "Backup driver"].concat(d && jobOf(d) === "Helper" ? "Helper" : []) : ["Driver", "Helper"]).map((j) => [j, j])} />
      {(byStops || !known) && <Choice name="pay" label="Paid" value={[was]} onPick={setPay} options={[...(known ? [] : [["keep", payText(d)]]), ["day", "By the day"], ...(otr ? [["mile", "By the mile"]] : []), ...(byStops ? [["stop", "By the stop"], ["extra", "Day plus extra stops"]] : []), ...(otr ? [["none", "Not on the pay sheet"]] : [])]} />}
      {pay === "mile" && <p className="dim">Pay by the mile goes through Pay runs, on the pay sheet page. You type the miles there.</p>}
      {pay !== "keep" && pay !== "none" && <Num key={pay} name="rate" label={pay === "mile" ? "Pay for a mile" : pay === "stop" ? "Pay for each stop" : "Pay for a day"} value={d && (pay === was || ([pay, was].every((k) => k === "day" || k === "extra"))) ? d.payRate : ""} />}
      {pay === "extra" && <div className="acts"><Num name="after" label="Stops the day covers" value={plan.after ?? ""} /><Num name="extra" label="Each stop after" value={plan.extra ?? ""} /></div>}
      <Text name="phone" label="Phone" type="tel" value={d?.phone} />
      {children}
    </Sheet>
  );
}

// Pay that a person typed is never removed without asking.
function KeptPay({ rows, near, onRemove, onClose }) {
  const [one] = rows, many = rows.length > 1, day = (d) => near(d).replace(/^(Today|Tomorrow|Yesterday)$/, (m) => m.toLowerCase());
  return (
    <Sheet title={many ? "Some pay is still on the sheet" : `${one.name} still has ${$(one.rate)}`} save="Remove it" cancel="Keep it" onClose={onClose} onSave={(f) => {
      const ids = many ? rows.filter((r) => f.all("rows").includes(r.id)).map((r) => r.id) : [one.id];
      if (!ids.length) return "Tap whose pay to remove, or tap Keep it.";
      onRemove(ids);
    }}>
      <p>{many ? "These amounts were" : "This amount was"} changed by hand, so {many ? "they stay" : "it stays"} on the pay sheet for {day(one.date)} even though the work is no longer marked done.</p>
      {many ? <Choice name="rows" many label="Remove pay for" options={rows.map((r) => [r.id, r.name, [$(r.rate), r.note].filter(Boolean).join(", ")])} /> : one.note && <p className="dim">Note: {one.note}</p>}
    </Sheet>
  );
}

function MilesForm({ t, s, onSave, onClose }) {
  const [done, setDone] = useState(false);
  return (
    <Sheet title={`${t.name}, miles`} onClose={onClose} onSave={(f) => {
      const n = f.num("miles"), at = done ? f.num("next") : undefined;
      if (n == null || !(n >= 0)) return "Enter the miles, such as 84500.";
      if (done && at != null && !(at > n)) return "The next service should be more than the miles now.";
      onSave(Math.round(n), at == null ? at === null ? "" : undefined : Math.round(at));
    }}>
      <Num name="miles" label="Miles now" value={s.now ?? ""} />
      <Choice name="serviced" label={s.at ? "Was it just serviced?" : "Track the next service?"} value={["n"]} onPick={(v) => setDone(v === "y")} options={[["n", "No"], ["y", "Yes"]]} />
      {done && <Num name="next" label="Next service at (miles)" value={(s.now || 0) + 5000} />}
    </Sheet>
  );
}

function SettleForm({ c, cost, people, canPay, getFile, onSave, onEdit, onClose }) {
  const [who, setWho] = useState("co");
  const back = who !== "co" && who !== "none";
  return (
    <Sheet title={`Settle: ${c.itemDescription || c.damageDescription || "damage"}`} save="Settle it" onClose={onClose} onSave={(f) => {
      const n = f.num("amount"), weekly = f.num("weekly");
      if (who !== "none" && !(n > 0)) return "Enter the final amount.";
      if (back && weekly != null && !(weekly > 0)) return "Enter how much to take off each week, or leave it empty.";
      onSave({ n, who, weekly });
    }}>
      <Photo id={c.photoId} getFile={getFile} />
      <Num name="amount" label="Final amount" value={cost ?? ""} />
      <Choice name="pays" label="Who pays" value={["co"]} onPick={setWho} options={[["co", "The company"], ...(canPay ? people.map((d) => [d.id, d.name]) : []), ["none", "No cost to us"]]} />
      {back && <Num name="weekly" label="Take off their pay each week (empty means all at once)" />}
      <button type="button" onClick={onEdit}>Edit the details or delete</button>
    </Sheet>
  );
}

// Loads only when asked, because photos are large and phones may be on mobile data.
function Photo({ id, getFile, alt = "The damage" }) {
  const [state, setState] = useState("");
  if (!id) return null;
  if (state.startsWith("data:image/")) return <img className="photo" src={state} alt={alt} />;
  const load = async () => { setState("Loading…"); try { setState(await getFile(id)); } catch { setState("The photo could not be loaded."); } };
  return state ? <p className="dim">{state}</p> : <button type="button" onClick={load}>See the photo</button>;
}
