// ─── freePaySheet.js ─────────────────────────────────────────────────────────
// The free calculator at /paysheet. No login, no server: everything stays in this browser.
// It uses the same math as the real pay sheet (paySheet.js), so both always agree.
//
// How it works: `state` holds everything on the page. Every change edits state, then draw()
// rebuilds the cards from it. That is the same idea React uses, small enough to do by hand.
// ─────────────────────────────────────────────────────────────────────────────
import { isoDate, parseDay } from "./dates.js";
import { DAY_NAMES, DEFAULT_WEEK_START, KINDS, addDays, cents, describe, money, totals, weekStartOf } from "./paySheet.js";

const KEY = "cos_free_pay_sheet";
const LINK = "contractoroshub.com/paysheet";
const $ = (id) => document.getElementById(id);
// Names and notes are typed by people, so make them plain text before they go into HTML.
const safe = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
// "$1,250.50" → 1250.5. Anything that is not a plain amount → NaN.
const readAmount = (text) => {
  const t = String(text).replace(/[$,\s]/g, "");
  return /^\d{1,7}(\.\d{1,2})?$/.test(t) ? parseFloat(t) : NaN;
};

const blank = () => ({ startsOn: DEFAULT_WEEK_START, back: 0, example: false, people: [] });
// days: position in the week (0 to 6) → { rate, note }
// extras: { id, type, owed, take, note }, where take is what comes off (or is added) this week
const sample = () => {
  const days = (list, rate, changed = {}) => Object.fromEntries(list.map((i) => [i, { rate, note: "", ...changed[i] }]));
  return {
    ...blank(), example: true,
    people: [
      { id: "a", name: "Marcus", rate: 200, days: days([0, 2, 3, 4, 5], 200, { 4: { rate: 240, note: "Long route" } }), extras: [{ id: "a1", type: "damages", owed: 400, take: 50, note: "Dented fridge" }] },
      { id: "b", name: "Luis", rate: 160, days: days([0, 2, 3, 4], 160), extras: [{ id: "b1", type: "advance", owed: 100, take: 100, note: "" }] },
    ],
  };
};

const load = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && Array.isArray(saved.people)) return { ...blank(), ...saved };
  } catch { /* storage is blocked or damaged: start fresh */ }
  return sample();
};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* still works, just not remembered */ } };
let state = load();

const weekStart = () => addDays(weekStartOf(isoDate(), state.startsOn), -7 * state.back);
const short = (day) => parseDay(day).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const weekday = (day) => parseDay(day).toLocaleDateString("en-US", { weekday: "short" });
const weekText = (start = weekStart()) => `${short(start)} to ${short(addDays(start, 6))}`;

// The same row shape the real pay sheet stores, so totals() and describe() work on it.
const rowsOf = (p) => [
  ...Object.entries(p.days).map(([i, d]) => ({ type: "day", date: addDays(weekStart(), +i), ...d })),
  ...p.extras.filter((x) => x.take > 0).map((x) => ({ ...x, amount: x.take })),
];
const leftOver = (x) => (x.type === "bonus" ? 0 : cents(x.owed) - cents(x.take));
const extraText = (x) =>
  `${KINDS[x.type].label} ${KINDS[x.type].sign < 0 ? "−" : "+"}${money(cents(x.take))}${x.note ? `: ${x.note}` : ""}${leftOver(x) > 0 ? ` (${money(leftOver(x))} still owed)` : ""}`;

function summary(p) {
  const rows = rowsOf(p), t = totals(rows);
  return [
    `Pay for ${p.name}, ${weekText()}`,
    `${t.days.length} ${t.days.length === 1 ? "day" : "days"}: ${describe(t.days) || money(0)}`,
    ...t.days.filter((d) => d.note).map((d) => `${weekday(d.date)} ${money(cents(d.rate))}: ${d.note}`),
    ...p.extras.map(extraText),
    `Total: ${money(t.send)}`,
    "",
    `Made with ContractorOS: ${LINK}`,
  ].join("\n");
}

// ── Drawing ──────────────────────────────────────────────────────────────────
function card(p) {
  const rows = rowsOf(p), t = totals(rows), start = weekStart();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = p.days[i], day = addDays(start, i);
    const changed = d && (cents(d.rate) !== cents(p.rate) || d.note);
    return `<button data-do="day" data-id="${p.id}" data-day="${i}" class="${d ? (changed ? "changed" : "on") : ""}"
      aria-label="${safe(p.name)}, ${weekday(day)} ${short(day)}, ${d ? money(cents(d.rate)) : "not worked"}">${weekday(day)}<b>${d ? d.rate : "–"}</b></button>`;
  }).join("");
  const notes = t.days.filter((d) => d.note).map((d) => `<li>${weekday(d.date)} ${money(cents(d.rate))}: ${safe(d.note)}</li>`).join("");
  const extras = p.extras.map((x) => `<li><button class="link" data-do="extra" data-id="${p.id}" data-extra="${x.id}">${safe(extraText(x))}</button></li>`).join("");
  return `<section class="card" aria-label="${safe(p.name)}">
    <div class="head">
      <div><button class="link" data-do="person" data-id="${p.id}">${safe(p.name)}</button><p class="dim">${money(cents(p.rate))} a day</p></div>
      <div class="big ${t.net < 0 ? "bad" : ""}">${money(t.send)}</div>
    </div>
    <div class="days">${days}</div>
    ${notes || extras ? `<ul>${notes}${extras}</ul>` : ""}
    ${t.net < 0 ? `<p class="bad">You’re taking off ${money(-t.net)} more than they earned. Lower what comes off this week.</p>` : ""}
    <div class="actions">
      <button data-do="extra" data-id="${p.id}">Advance, damages or bonus</button>
      <button data-do="send" data-id="${p.id}" ${t.net < 0 || !rows.length ? "disabled" : ""}>Send ${safe(p.name)} the total</button>
    </div>
  </section>`;
}

function draw() {
  save();
  const start = weekStartOf(isoDate(), state.startsOn);
  $("starts").innerHTML = DAY_NAMES.map((d, i) => `<option value="${i}" ${i === state.startsOn ? "selected" : ""}>${d}</option>`).join("");
  $("which").innerHTML = ["This week", "Last week"].map((t, i) => `<option value="${i}" ${i === state.back ? "selected" : ""}>${t}, ${weekText(addDays(start, -7 * i))}</option>`).join("");
  $("example").hidden = !state.example;
  // Rebuilding the cards drops keyboard focus, so find the same button again afterwards.
  const { do: what, id, day, extra } = document.activeElement?.dataset || {};
  $("crew").innerHTML = state.people.map(card).join("");
  if (what) [...$("crew").querySelectorAll(`[data-do="${what}"]`)].find((b) => b.dataset.id === id && b.dataset.day === day && b.dataset.extra === extra)?.focus();
  $("total").textContent = money(state.people.reduce((sum, p) => sum + totals(rowsOf(p)).send, 0));
  $("copy-all").disabled = $("clear").disabled = !state.people.length;
}

let toastTimer;
function toast(text, undo) {
  const box = $("toast");
  box.textContent = text;
  if (undo) {
    const b = document.createElement("button");
    b.textContent = "Undo";
    b.onclick = () => { undo(); box.hidden = true; };
    box.append(b);
  }
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, undo ? 9000 : 4000);
}
// Runs a change that removes something, and offers to put it back.
function removing(text, change) {
  const before = JSON.stringify(state);
  change(); draw();
  toast(text, () => { state = JSON.parse(before); draw(); });
}

// ── Pop-up forms ─────────────────────────────────────────────────────────────
const box = $("box");
// save() returns an error message, or nothing when it worked.
function openForm(title, fields, save, remove) {
  box.innerHTML = `<form novalidate><h2 id="box-title">${safe(title)}</h2>${fields}<p class="error" role="alert"></p>
    <div class="two"><button type="button" data-close>Cancel</button><button class="main">Save</button></div>
    ${remove ? `<button type="button" data-remove>${remove.label}</button>` : ""}</form>`;
  box.setAttribute("aria-labelledby", "box-title");
  box.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const error = save();
    if (error) { box.querySelector(".error").textContent = error; return; }
    box.close(); draw();
  };
  box.querySelector("[data-close]").onclick = () => box.close();
  if (remove) box.querySelector("[data-remove]").onclick = () => { box.close(); remove.run(); };
  box.showModal();
}
const input = (id, label, value, money = true) =>
  `<label>${label}<input id="${id}" value="${safe(value)}" autocomplete="off" ${money ? 'inputmode="decimal"' : 'maxlength="80"'} /></label>`;

function dayForm(p, i) {
  const d = p.days[i], day = addDays(weekStart(), i);
  openForm(`${p.name}, ${weekday(day)} ${short(day)}`,
    `${input("f-rate", "Pay for this day", d.rate)}${input("f-note", "Why it’s different (optional)", d.note, false)}`,
    () => {
      const rate = readAmount($("f-rate").value);
      if (!(rate > 0)) return "Enter an amount above 0, such as 220.";
      p.days[i] = { rate, note: $("f-note").value.trim() };
    },
    { label: "Didn’t work this day", run: () => removing("Day removed", () => { delete p.days[i]; }) });
}

function personForm(p) {
  openForm("Edit person", `${input("f-name", "Name", p.name, false)}${input("f-rate", "Usual pay per day", p.rate)}`,
    () => {
      const name = $("f-name").value.trim(), rate = readAmount($("f-rate").value);
      if (!name) return "Enter a name.";
      if (!(rate > 0)) return "Enter an amount above 0, such as 180.";
      // Days at the old usual rate move to the new one. Days changed by hand stay as they are.
      Object.values(p.days).forEach((d) => { if (cents(d.rate) === cents(p.rate)) d.rate = rate; });
      Object.assign(p, { name, rate });
    },
    { label: "Remove this person", run: () => removing(`${p.name} removed`, () => { state.people = state.people.filter((x) => x.id !== p.id); }) });
}

function extraForm(p, x) {
  let type = x?.type || "advance", takeTouched = !!x;
  openForm(x ? `${p.name}, ${KINDS[type].label.toLowerCase()}` : p.name,
    `<div class="kinds" role="group" aria-label="Type">${["advance", "damages", "bonus"].map((k) => `<button type="button" data-kind="${k}">${KINDS[k].label}</button>`).join("")}</div>
     ${input("f-owed", "Full amount", x ? (x.type === "bonus" ? x.take : x.owed) : "")}
     <div id="f-part">${input("f-take", "Take off this week", x ? x.take : "")}<p class="dim" id="f-left" aria-live="polite"></p></div>
     ${input("f-note", "Note (optional)", x?.note || "", false)}`,
    () => {
      const owed = readAmount($("f-owed").value), bonus = type === "bonus";
      const take = bonus ? owed : readAmount($("f-take").value);
      if (!(owed > 0)) return "Enter an amount above 0, such as 60.";
      if (!(take >= 0)) return "Enter how much to take off this week. It can be 0.";
      if (take > owed) return "That’s more than the full amount.";
      const next = { id: x?.id || newId(), type, owed, take, note: $("f-note").value.trim() };
      if (x) p.extras = p.extras.map((e) => (e.id === x.id ? next : e));
      else p.extras.push(next);
    },
    x && { label: "Remove this", run: () => removing("Removed", () => { p.extras = p.extras.filter((e) => e.id !== x.id); }) });
  const refresh = () => {
    if (!takeTouched) $("f-take").value = $("f-owed").value; // all of it, unless they say otherwise
    box.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.kind === type));
    $("f-part").hidden = type === "bonus";
    const left = cents(readAmount($("f-owed").value)) - cents(readAmount($("f-take").value));
    $("f-left").textContent = left > 0 ? `${money(left)} will still be owed after this week.` : "";
  };
  box.querySelectorAll("[data-kind]").forEach((b) => { b.onclick = () => { type = b.dataset.kind; refresh(); }; });
  $("f-owed").oninput = refresh;
  $("f-take").oninput = () => { takeTouched = true; refresh(); };
  refresh();
}

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch {
    box.innerHTML = `<form method="dialog"><h2>Copy this</h2><textarea rows="9" readonly>${safe(text)}</textarea><button class="main">Done</button></form>`;
    box.showModal();
    box.querySelector("textarea").select();
  }
}
async function send(p) {
  const text = summary(p);
  // Phones can open the share menu (Messages, WhatsApp). Computers copy the text instead.
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ text }); return; }
    catch (e) { if (e.name === "AbortError") return; } // they closed the menu
  }
  copy(text, `Copied. Paste it in a message to ${p.name}.`);
}

// ── Taps and typing ──────────────────────────────────────────────────────────
$("crew").onclick = (e) => {
  const b = e.target.closest("[data-do]");
  if (!b) return;
  const p = state.people.find((x) => x.id === b.dataset.id);
  if (b.dataset.do === "person") return personForm(p);
  if (b.dataset.do === "extra") return extraForm(p, p.extras.find((x) => x.id === b.dataset.extra));
  if (b.dataset.do === "send") return send(p);
  const i = +b.dataset.day;
  if (p.days[i]) return dayForm(p, i);
  p.days[i] = { rate: p.rate, note: "" };
  draw();
};
$("add").onsubmit = (e) => {
  e.preventDefault();
  const name = $("name").value.trim(), rate = readAmount($("rate").value);
  const error = !name ? "Enter a name." : !(rate > 0) ? "Enter their pay per day, such as 180." : "";
  $("add-error").textContent = error;
  if (error) return $(name ? "rate" : "name").focus();
  if (state.example) state = { ...blank(), startsOn: state.startsOn, back: state.back }; // don't mix real and made-up people
  state.people.push({ id: newId(), name, rate, days: {}, extras: [] });
  $("add").reset();
  draw();
  $("name").focus({ preventScroll: true });
  toast(`${name} added. Tap the days they worked.`);
};
$("starts").onchange = (e) => { state.startsOn = +e.target.value; draw(); };
$("which").onchange = (e) => { state.back = +e.target.value; draw(); };
$("mine").onclick = () => { state = { ...blank(), startsOn: state.startsOn }; draw(); $("name").focus(); };
$("clear").onclick = () => removing("Cleared", () => { state = { ...blank(), startsOn: state.startsOn }; });
$("copy-all").onclick = () => copy([
  `Pay for ${weekText()}`,
  ...state.people.map((p) => `${p.name}: ${money(totals(rowsOf(p)).send)} (${describe(rowsOf(p)) || "no days"})`),
  `Total: ${$("total").textContent}`,
].join("\n"), "List copied");

draw();
