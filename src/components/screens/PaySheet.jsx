import { useEffect, useRef, useState } from "react";
import { isoDate, parseDay } from "../../dates.js";
import { isLinkedExpense } from "../../money.js";
import {
  KINDS, DAY_NAMES, DEFAULT_WEEK_START, addDays, cents, dayId, dayPay, debtsOf, describe, fitDeductions, leftOn, makePayRun, money, personWeek, planOf, planOfRow, planText, rowsFor, samePlan, weekStartOf,
} from "../../paySheet.js";

// Payroll → Pay sheet. Tap the days each person worked; the math lives in src/paySheet.js.
// Text and buttons are larger than on other screens because this one is used on a phone.

const INK = "#f1ede2", DIM = "#b3aea2", LINE = "#383734", CHANGED = "#f59e0b", BAD = "#ff8a80", OK = "#4ade80";
const FONT = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
const HEAD = "'Barlow Condensed',sans-serif";
const btn = { minHeight: 44, border: `1px solid ${LINE}`, borderRadius: 8, background: "transparent", color: INK, padding: "8px 14px", fontFamily: FONT, fontSize: 16, cursor: "pointer", touchAction: "manipulation" };
const card = { background: "#1b1b1a", borderRadius: 12, padding: 10, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 };
const row = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 };
const big = { fontFamily: HEAD, fontSize: 30, fontWeight: 700, lineHeight: 1, whiteSpace: "nowrap" };
const small = { color: DIM, fontSize: 14, margin: 0 };
const field = { width: "100%", minHeight: 48, border: "1px solid #6b685f", borderRadius: 8, background: "#111", color: INK, padding: "8px 12px", fontSize: 18, fontFamily: FONT };
const label = { display: "grid", gap: 4, fontSize: 15 };

// "$1,250.50" → 1250.5. Anything that is not a plain amount → NaN.
const readAmount = (text) => {
  const t = String(text).replace(/[$,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(t) ? parseFloat(t) : NaN;
};

// Pay per stop can have up to four decimals, such as 1.725.
const readRate = (text) => {
  const t = String(text).replace(/[$,\s]/g, "");
  return /^\d*\.?\d{1,4}$|^\d+(\.\d{1,4})?$/.test(t) ? parseFloat(t) : NaN;
};
const usesStops = (r) => planOfRow(r).kind !== "day";

function Amount({ id = "ps-amount", title, value, onChange, by = 10 }) {
  const step = (n) => onChange(String(Math.max(0, Math.round((readRate(value) || 0) * 1e4) + Math.round(n * 1e4)) / 1e4));
  return (
    <div style={label}>
      <label htmlFor={id}>{title}</label>
      <div style={{ display: "grid", gridTemplateColumns: "64px minmax(0,1fr) 64px", gap: 8 }}>
        <button type="button" style={btn} aria-label={`${by} less`} onClick={() => step(-by)}>−{by}</button>
        <input id={id} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} style={{ ...field, textAlign: "center" }} />
        <button type="button" style={btn} aria-label={`${by} more`} onClick={() => step(by)}>+{by}</button>
      </div>
    </div>
  );
}

function Sheet({ title, children, onClose }) {
  const ref = useRef(null);
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className="ps-dialog" onClose={onClose} aria-label={title}>
      <h2 style={{ fontFamily: HEAD, fontSize: 26, fontWeight: 700, margin: "0 0 12px" }}>{title}</h2>
      {children}
    </dialog>
  );
}

function Form({ title, onClose, onSave, error, children }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <form noValidate style={{ display: "grid", gap: 14 }} onSubmit={(e) => { e.preventDefault(); onSave(); }}>
        {children}
        {error && <p role="alert" style={{ color: BAD, margin: 0 }}>{error}</p>}
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" style={{ ...btn, flex: 1 }} onClick={onClose}>Cancel</button>
          <button className="ps-main" style={{ ...btn, flex: 1 }}>Save</button>
        </div>
      </form>
    </Sheet>
  );
}

function DayForm({ person, item, onSave, onClear, onClose }) {
  const [rate, setRate] = useState(String(item.rate));
  const [note, setNote] = useState(item.note || "");
  const [error, setError] = useState("");
  const day = parseDay(item.date).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  return (
    <Form title={`${person.name}, ${day}`} onClose={onClose} error={error} onSave={() => {
      const r = readAmount(rate);
      if (!(r > 0)) return setError("Enter a rate above 0, such as 220.");
      onSave({ rate: r, note: note.trim() });
    }}>
      <p style={small}>Only this day changes. The usual rate stays {money(cents(person.rate))}.</p>
      <Amount title="Rate for this day" value={rate} onChange={setRate} />
      <label style={label}>Why (optional)
        <input value={note} maxLength={80} autoComplete="off" placeholder="Long route, extra helper…" onChange={(e) => setNote(e.target.value)} style={field} />
      </label>
      <button type="button" style={btn} onClick={onClear}>Didn’t work this day</button>
    </Form>
  );
}

// A day that depends on stops: how many, and the rate that day.
function StopsForm({ person, item, date, onSave, onClear, onClose }) {
  const plan = item ? planOfRow(item) : person.plan, byStop = plan.kind === "stop";
  const [stops, setStops] = useState(item ? String(item.stops) : "");
  const [rate, setRate] = useState(String(plan.rate));
  const [note, setNote] = useState(item?.note || "");
  const [error, setError] = useState("");
  const n = stops.trim() === "" && !byStop ? 0 : readAmount(stops), r = byStop ? readRate(rate) : readAmount(rate);
  const pay = n >= 0 && r > 0 ? dayPay({ ...plan, rate: r }, n) : null;
  const day = parseDay(date).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  return (
    <Form title={`${person.name}, ${day}`} onClose={onClose} error={error} onSave={() => {
      if (!(byStop ? n > 0 : n >= 0) || n % 1) return setError("Enter the stops as a whole number, such as 120.");
      if (!(r > 0)) return setError(byStop ? "Enter the pay for each stop, such as 1.75." : "Enter a rate above 0, such as 220.");
      onSave({ ...pay, note: note.trim() });
    }}>
      <Amount id="ps-stops" title="Stops this day" value={stops} onChange={setStops} />
      <Amount id="ps-rate" title={byStop ? "Pay for each stop, this day only" : "Day rate, this day only"} value={rate} onChange={setRate} by={byStop ? 0.05 : 10} />
      <p style={small} aria-live="polite">{pay && (n > 0 || !byStop) ? `${describe([{ type: "day", ...pay }])} = ${money(cents(pay.rate))}. ` : ""}Usual pay: {planText(person.plan)}.</p>
      <label style={label}>Why (optional)
        <input value={note} maxLength={80} autoComplete="off" placeholder="Long route, holiday…" onChange={(e) => setNote(e.target.value)} style={field} />
      </label>
      {item && <button type="button" style={btn} onClick={onClear}>Didn’t work this day</button>}
    </Form>
  );
}

// Adds or edits a bonus, or a debt (damages or an advance) and how much of it to take off this week.
function ExtraForm({ person, bonus, debt, paidBefore = 0, payBefore, suggest, onSave, onRemove, onClose }) {
  const editing = bonus || debt;
  const [type, setType] = useState(bonus ? "bonus" : debt?.kind || "damages");
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [take, setTake] = useState(debt ? String(suggest) : null); // null = all of it
  const [note, setNote] = useState(editing?.note || "");
  const [error, setError] = useState("");
  const isDebt = type !== "bonus";
  const total = readAmount(amount);
  const takeText = take ?? amount;
  const left = cents(total) - paidBefore - cents(readAmount(takeText));
  return (
    <Form title={editing ? `${person.name}, ${KINDS[type].label.toLowerCase()}` : person.name} onClose={onClose} error={error} onSave={() => {
      if (!(total > 0)) return setError("Enter an amount above 0, such as 60.");
      const now = isDebt ? readAmount(takeText) : 0;
      if (!(now >= 0)) return setError("Enter how much to take off this week. It can be 0.");
      if (isDebt && left < 0) return setError(`That is ${money(-left)} more than they owe.`);
      onSave({ type, amount: total, take: now, note: note.trim() });
    }}>
      {!editing && (
        <div role="group" aria-label="Type" style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 6 }}>
          {Object.entries(KINDS).map(([k, v]) => (
            <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)}
              style={{ ...btn, padding: 4, ...(type === k ? { background: INK, color: "#111", fontWeight: 600 } : {}) }}>{v.label}</button>
          ))}
        </div>
      )}
      <Amount id="ps-amount" title={isDebt ? "Full amount owed" : "Bonus to add"} value={amount} onChange={setAmount} />
      {isDebt && (
        <>
          <Amount id="ps-take" title="Take off this week" value={takeText} onChange={setTake} />
          <p style={small} aria-live="polite">
            Pay this week before this is {money(payBefore)}.{" "}
            {paidBefore > 0 && `${money(paidBefore)} was taken off in other weeks. `}
            {left > 0 ? `${money(left)} will carry over.` : left === 0 && total > 0 ? "This clears it." : ""}
          </p>
        </>
      )}
      <label style={label}>Note (optional)
        <input value={note} maxLength={80} autoComplete="off" onChange={(e) => setNote(e.target.value)} style={field} />
      </label>
      {editing && onRemove && <button type="button" style={btn} onClick={onRemove}>{debt ? "Delete all of this" : "Remove this"}</button>}
      {debt && !onRemove && <p style={small}>Part of this is in a paid week, so it can’t be deleted.</p>}
    </Form>
  );
}

const KINDS_OF_PAY = [["day", "By the day"], ["stop", "By the stop"], ["extra", "Day plus extra stops"]];
function PersonForm({ person, byStops, canUpdateWeek, onSave, onRemove, onClose }) {
  const was = person?.plan;
  const [name, setName] = useState(person?.name || "");
  const [kind, setKind] = useState(was?.kind || "day");
  const [rate, setRate] = useState(was?.rate > 0 ? String(was.rate) : "");
  const [extra, setExtra] = useState(was?.extra ? String(was.extra) : "");
  const [after, setAfter] = useState(was?.after ? String(was.after) : "");
  const [week, setWeek] = useState(false);
  const [error, setError] = useState("");
  const byStop = kind === "stop", same = was?.kind === kind;
  const pick = (k) => { if ((k === "stop") !== byStop) setRate((was?.kind === "stop") === (k === "stop") && was?.rate > 0 ? String(was.rate) : ""); setKind(k); };
  return (
    <Form title={person ? "Edit person" : "Add a person"} onClose={onClose} error={error} onSave={() => {
      const r = byStop ? readRate(rate) : readAmount(rate), more = readRate(extra), over = after.trim() === "" ? 0 : readAmount(after);
      if (!name.trim()) return setError("Enter a name.");
      if (!(r > 0)) return setError(byStop ? "Enter the pay for each stop, such as 1.75." : "Enter a daily rate above 0, such as 180.");
      if (kind === "extra" && !(more > 0)) return setError("Enter the pay for each extra stop, such as 1.");
      if (kind === "extra" && (!(over >= 0) || over % 1)) return setError("Enter how many stops the day rate covers, such as 100.");
      onSave({ name: name.trim(), plan: kind === "extra" ? { kind, rate: r, extra: more, after: over } : { kind, rate: r }, week: week && same });
    }}>
      <label style={label}>Name
        <input value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} style={field} />
      </label>
      {byStops && <div role="group" aria-label="Paid" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {KINDS_OF_PAY.map(([k, text]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => pick(k)}
            style={{ ...btn, flex: "1 1 auto", ...(kind === k ? { background: INK, color: "#111", fontWeight: 600 } : {}) }}>{text}</button>
        ))}
      </div>}
      <Amount title={byStop ? "Usual pay for each stop" : "Usual daily rate"} value={rate} onChange={setRate} by={byStop ? 0.05 : 10} />
      {kind === "extra" && <>
        <Amount id="ps-after" title="Stops the day rate covers" value={after} onChange={setAfter} />
        <Amount id="ps-extra" title="Pay for each stop after that" value={extra} onChange={setExtra} by={0.25} />
      </>}
      {person && <p style={small}>Days already {kind === "day" ? "tapped" : "entered"} keep the rate they had.</p>}
      {canUpdateWeek && same && (
        <label style={{ display: "flex", gap: 10, alignItems: "center", minHeight: 44, fontSize: 15 }}>
          <input type="checkbox" checked={week} onChange={(e) => setWeek(e.target.checked)} style={{ width: 22, height: 22, flexShrink: 0 }} />
          Use the new rate for this week’s usual days too
        </label>
      )}
      {person && <button type="button" style={btn} onClick={onRemove}>No longer works here</button>}
      {!person && <p style={small}>This also adds them to your list of drivers.</p>}
    </Form>
  );
}

export default function PaySheet({ accent, byStops, drivers, setDrivers, payroll, setPayroll, setExpenses, paySheet, setPaySheet, settings, setSettings }) {
  const today = isoDate();
  const startsOn = settings.payWeekStart ?? DEFAULT_WEEK_START;
  // A day inside the week on screen. Opens on last week if someone there still needs paying.
  const [viewDay, setViewDay] = useState(() => {
    const last = addDays(weekStartOf(today, startsOn), -7);
    const owed = [...new Set(paySheet.map((r) => r.driverId))].some((id) => personWeek(paySheet, payroll, id, last).open.length);
    return owed ? last : today;
  });
  const [listView, setListView] = useState(false);
  const [open, setOpen] = useState(null); // which form is showing
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const start = weekStartOf(viewDay, startsOn);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const fmt = (d) => parseDay(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const week = `${fmt(start)} to ${fmt(dates[6])}`;

  // People paid by the day or by the stop, plus anyone else with days this week (even if since removed).
  const paidHere = (d) => d.payType === "per_day" || (byStops && d.payType === "per_stop");
  const daily = drivers.filter((d) => d.status === "active" && paidHere(d));
  const others = drivers.filter((d) => d.status === "active" && !paidHere(d)).length;
  const people = daily.map((d) => ({ id: d.id, name: d.name, plan: planOf(d, byStops), driver: d }));
  paySheet.forEach((r) => {
    if (r.type === "debt" || r.date < start || r.date > dates[6] || people.some((p) => String(p.id) === String(r.driverId))) return;
    const d = drivers.find((x) => String(x.id) === String(r.driverId));
    people.push({ id: r.driverId, name: d?.name || r.name, plan: parseFloat(d?.payRate) ? planOf(d, byStops) : planOfRow(r.type === "day" ? r : { rate: 0 }), driver: d, gone: true });
  });
  const list = people.map((p) => ({ ...p, rate: p.plan.rate, week: personWeek(paySheet, payroll, p.id, start), debts: debtsOf(paySheet, p.id, dates[6]) }));
  const active = list.filter((p) => p.week.rows.length);
  const unpaid = active.filter((p) => !p.week.settled);
  const ready = unpaid.filter((p) => p.week.due.net >= 0); // the rest need their deductions lowered first
  const left = unpaid.reduce((sum, p) => sum + p.week.due.send, 0);

  // A day at the person's usual rate, not one that was changed.
  const isUsual = (p, r) => r.type === "day" && (p.plan.kind === "day" ? !usesStops(r) && cents(r.rate) === cents(p.rate) : samePlan(planOfRow(r), p.plan));

  const say = (text, undo) => setToast({ text, undo });
  const close = () => setOpen(null);
  const addRow = (r) => setPaySheet((s) => [...s.filter((x) => x.id !== r.id), r]);
  const editRow = (id, change) => setPaySheet((s) => s.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const removeRow = (r, text) => { setPaySheet((s) => s.filter((x) => x.id !== r.id)); say(text, () => addRow(r)); };
  const dayRow = (p, date) => ({ id: dayId(p.id, date), type: "day", driverId: p.id, name: p.name, date, rate: p.rate, note: "", runId: null });

  const locked = (p) => say(`${p.name} is marked paid for this week. Undo that on the pay list to change it.`);
  const tapDay = (p, date) => {
    const r = p.week.rows.find((x) => x.type === "day" && x.date === date);
    if (p.week.settled || (r && p.week.isPaidRow(r))) return locked(p);
    if (r) return setOpen({ form: usesStops(r) ? "stops" : "day", person: p, item: r, date });
    if (!(p.rate > 0)) return setOpen({ form: "person", person: p }); // no usual rate yet
    if (p.plan.kind !== "day") return setOpen({ form: "stops", person: p, date });
    setToast(null);
    addRow(dayRow(p, date));
  };

  const undoPaid = (runs) => {
    setPayroll((s) => s.filter((r) => !runs.some((x) => x.id === r.id)));
    setExpenses((s) => s.filter((e) => !runs.some((run) => isLinkedExpense(e, "payroll", run, run.gross))));
  };
  // Marks one person, or several at once, as paid. Everyone still gets their own pay run and expense.
  const markPaid = (group) => {
    const made = group.map((p) => makePayRun({ driverId: p.id, name: p.name, payType: p.plan.kind === "stop" ? "per_stop" : "per_day", payRate: p.rate, open: p.week.open, start, today, payroll }));
    const runs = made.map((m) => m.run), expenses = made.map((m) => m.expense).filter(Boolean);
    const runOf = Object.fromEntries(group.flatMap((p, i) => p.week.open.map((r) => [r.id, runs[i].id])));
    setPayroll((s) => [...runs, ...s.filter((r) => !runs.some((x) => x.id === r.id))]);
    if (expenses.length) setExpenses((s) => [...expenses, ...s.filter((e) => !expenses.some((x) => x.id === e.id))]);
    setPaySheet((s) => s.map((r) => (r.id in runOf ? { ...r, runId: runOf[r.id] } : r)));
    say(group.length === 1 ? `${group[0].name} marked paid` : `${group.length} people marked paid`, () => undoPaid(runs));
  };

  const savePerson = (p, { name, plan, week: wholeWeek }) => {
    const pay = { payType: plan.kind === "stop" ? "per_stop" : "per_day", payRate: String(plan.rate), ...((plan.extra || p?.plan.extra) && { bonusRate: plan.extra || "", bonusAfter: plan.after || "" }) };
    if (!p) setDrivers((s) => [...s, { name, route: "", ...pay, ytdPay: "", phone: "", hireDate: "", status: "active", id: Date.now(), incidents: [], scores: [] }]);
    else {
      setDrivers((s) => s.map((d) => (String(d.id) === String(p.id) ? { ...d, name, ...pay, ...(plan.kind === p.plan.kind && { payType: d.payType }) } : d)));
      if (wholeWeek) {
        const ids = p.week.open.filter((r) => isUsual(p, r)).map((r) => r.id);
        setPaySheet((s) => s.map((r) => (ids.includes(r.id) ? { ...r, ...dayPay(plan, r.stops) } : r)));
      }
    }
    close();
  };
  const retire = (p) => {
    const set = (status) => setDrivers((s) => s.map((d) => (String(d.id) === String(p.id) ? { ...d, status } : d)));
    set("terminated"); close();
    const owes = paySheet.filter((r) => r.type === "debt" && String(r.driverId) === String(p.id)).reduce((sum, r) => sum + Math.max(0, leftOn(paySheet, r)), 0);
    say(`${p.name} is off the list. ${owes ? `${money(owes)} is still owed.` : "Past pay is kept."}`, () => set("active"));
  };

  // The form for a debt, whether or not some of it comes off this week.
  const openDebt = (p, debt) => {
    const mine = p.week.rows.find((r) => r.debtId === debt.id);
    if (p.week.settled || (mine && p.week.isPaidRow(mine))) return locked(p);
    const others = paySheet.filter((r) => r.debtId === debt.id && r.id !== mine?.id);
    const before = others.filter((r) => r.date < start).sort((a, b) => b.date.localeCompare(a.date))[0];
    const left = leftOn(paySheet, debt) / 100;
    setOpen({
      form: "extra", person: p, debt, thisWeek: mine,
      paidBefore: others.reduce((sum, r) => sum + cents(r.amount), 0),
      payBefore: p.week.due.net + cents(mine?.amount),
      suggest: mine ? mine.amount : Math.min(left, before ? before.amount : debt.weekly || left), // same as last time, or what was agreed
      canDelete: !others.some((r) => payroll.some((x) => x.id === r.runId)),
    });
  };
  const saveExtra = ({ person: p, bonus, debt, thisWeek }, { type, amount, take, note }) => {
    const base = { driverId: p.id, name: p.name, date: start, note };
    if (type === "bonus") {
      if (bonus) editRow(bonus.id, { amount, note });
      else addRow({ id: `bonus-${p.id}-${Date.now()}`, type, amount, runId: null, ...base });
    } else {
      const owed = debt ? { ...debt, amount, note } : { id: `debt-${p.id}-${Date.now()}`, type: "debt", kind: type, amount, ...base };
      const part = take > 0 && { id: `${owed.id}-${start}`, ...thisWeek, type, amount: take, debtId: owed.id, runId: null, ...base };
      setPaySheet((s) => [
        ...s.filter((r) => ![owed.id, thisWeek?.id, part && part.id].includes(r.id)).map((r) => (r.debtId === owed.id ? { ...r, note } : r)),
        owed, ...(part ? [part] : []),
      ]);
    }
    close();
  };
  const removeExtra = ({ bonus, debt }) => {
    const gone = paySheet.filter((r) => (debt ? r.id === debt.id || r.debtId === debt.id : r.id === bonus.id));
    const ids = gone.map((r) => r.id);
    setPaySheet((s) => s.filter((r) => !ids.includes(r.id)));
    say("Removed", () => setPaySheet((s) => [...s.filter((r) => !ids.includes(r.id)), ...gone]));
    close();
  };
  const fit = (p) => {
    const lower = fitDeductions(p.week.open), was = p.week.open;
    const ids = Object.keys(lower);
    setPaySheet((s) => s.map((r) => (r.id in lower ? { ...r, amount: lower[r.id] } : r)).filter((r) => !ids.includes(r.id) || r.amount > 0));
    say("Lowered to fit. The rest carries over.", () => setPaySheet((s) => [...s.filter((r) => !ids.includes(r.id)), ...was.filter((r) => ids.includes(r.id))]));
  };

  const lastWeek = daily.length && !active.length
    ? list.filter((p) => p.rate > 0 && p.plan.kind === "day").flatMap((p) => rowsFor(paySheet, p.id, addDays(start, -7)).filter((r) => r.type === "day" && !usesStops(r)).map((r) => dayRow(p, addDays(r.date, 7))))
    : [];
  const copyLastWeek = () => {
    const ids = lastWeek.map((r) => r.id);
    setPaySheet((s) => [...s.filter((r) => !ids.includes(r.id)), ...lastWeek]);
    say("Filled in at usual rates", () => setPaySheet((s) => s.filter((r) => !ids.includes(r.id))));
  };

  const copy = async (text, done) => {
    try { await navigator.clipboard.writeText(text); say(done); }
    catch { setOpen({ form: "copy", text }); }
  };
  const sent = (p) => p.week.paid + p.week.due.send;
  const copyList = () => copy([
    `Pay for ${week}`,
    ...active.map((p) => `${p.name}: ${money(sent(p))} (${describe(p.week.rows)})${p.week.settled ? " PAID" : ""}`),
    `Total: ${money(active.reduce((sum, p) => sum + sent(p), 0))}`,
  ].join("\n"), "List copied");

  const dayCard = (p) => {
    const w = p.week;
    const noted = w.rows.filter((r) => r.type === "day" && r.note);
    const extras = w.rows.filter((r) => r.type !== "day");
    const total = w.paid + w.due.net;
    const waiting = p.debts.filter((d) => d.left > 0 && !extras.some((r) => r.debtId === d.debt.id));
    const left = (r) => p.debts.find((d) => d.debt.id === r.debtId)?.left || 0;
    const line = { ...btn, border: 0, padding: 0, width: "100%", textAlign: "left", fontSize: 14, textDecoration: "underline", textUnderlineOffset: 4 };
    return (
      <section key={p.id} style={card} aria-label={p.name}>
        <div style={row}>
          <button style={{ ...btn, border: 0, padding: "0 4px", textAlign: "left", flex: 1, minWidth: 0, lineHeight: 1.25 }} disabled={!p.driver} onClick={() => setOpen({ form: "person", person: p })}>
            <span style={{ display: "block", fontSize: 18, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
            <span style={small}>{p.rate > 0 ? planText(p.plan) : "Tap to set the pay"}</span>
          </button>
          <div style={{ textAlign: "right" }}>
            <div style={{ ...big, color: total < 0 ? BAD : INK }}>{money(total)}</div>
            {w.settled ? <span style={{ color: OK, fontSize: 14, fontWeight: 600 }}>✓ Paid</span>
              : w.runs.length > 0 && <span style={{ color: CHANGED, fontSize: 14 }}>{money(w.due.send)} still to pay</span>}
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7,minmax(0,1fr))", gap: 4 }}>
          {dates.map((date) => {
            const r = w.rows.find((x) => x.type === "day" && x.date === date);
            const changed = r && (!isUsual(p, r) || r.note);
            const shown = !r ? "–" : planOfRow(r).kind === "stop" ? r.stops : p.plan.kind === "stop" ? `$${r.rate}` : r.rate; // stops, or the day's pay
            const name = parseDay(date).toLocaleDateString("en-US", { weekday: "short" });
            return (
              <button key={date} onClick={() => tapDay(p, date)} aria-label={`${p.name}, ${name} ${fmt(date)}, ${!r ? "not worked" : usesStops(r) ? `${r.stops} stops, ${money(cents(r.rate))}` : money(cents(r.rate))}`}
                style={{ ...btn, padding: "4px 0", minHeight: 56, fontSize: 13, lineHeight: 1.2, color: r ? (changed ? "#2b1c00" : "#3b3831") : DIM, background: r ? (changed ? CHANGED : INK) : "transparent", borderColor: r ? (changed ? CHANGED : INK) : LINE }}>
                {name}<b style={{ display: "block", fontFamily: HEAD, fontSize: 19, color: r ? "#111" : DIM }}>{shown}</b>{r && usesStops(r) && <span style={{ fontSize: 11, color: "#3b3831" }}>{r.perStop != null ? "stops" : `${r.stops} st.`}</span>}
              </button>
            );
          })}
        </div>
        {(noted.length > 0 || extras.length > 0 || waiting.length > 0) && (
          <ul style={{ listStyle: "none", margin: 0, padding: "0 4px", fontSize: 14, overflowWrap: "anywhere" }}>
            {noted.map((r) => <li key={r.id} style={{ padding: "4px 0" }}>{parseDay(r.date).toLocaleDateString("en-US", { weekday: "short" })} {usesStops(r) ? describe([r]) : money(cents(r.rate))}: {r.note}</li>)}
            {extras.map((r) => (
              <li key={r.id}>
                <button style={line} onClick={() => {
                  const debt = p.debts.find((d) => d.debt.id === r.debtId)?.debt;
                  if (debt) openDebt(p, debt);
                  else if (w.isPaidRow(r)) locked(p);
                  else setOpen({ form: "extra", person: p, bonus: r });
                }}>
                  {KINDS[r.type].label} {KINDS[r.type].sign < 0 ? "−" : "+"}{money(cents(r.amount))}{r.note ? `: ${r.note}` : ""}{left(r) > 0 ? ` (${money(left(r))} still owed)` : ""}
                </button>
              </li>
            ))}
            {waiting.map(({ debt, left: owed }) => (
              <li key={debt.id}>
                <button style={{ ...line, color: CHANGED }} onClick={() => openDebt(p, debt)}>
                  Owes {money(owed)}, {KINDS[debt.kind].label.toLowerCase()}{debt.note ? `: ${debt.note}` : ""}{w.settled ? "" : ". Tap to take some off"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {!w.settled && <button style={{ ...btn, alignSelf: "flex-start", fontSize: 15, color: DIM }} onClick={() => setOpen({ form: "extra", person: p, payBefore: w.due.net })}>Damages, advance or bonus</button>}
      </section>
    );
  };

  const payCard = (p) => {
    const w = p.week, due = w.due;
    return (
      <section key={p.id} style={card} aria-label={p.name}>
        <div style={row}>
          <div style={{ minWidth: 0 }}>
            <strong style={{ fontSize: 18, fontWeight: 600 }}>{p.name}</strong>
            <p style={small}>{describe(w.settled ? w.rows : w.open)}</p>
          </div>
          <div style={big}>{money(w.settled ? w.paid : due.send)}</div>
        </div>
        {!w.settled && due.net < 0 && <p style={{ color: BAD, margin: 0, fontSize: 15 }}>Deductions are {money(-due.net)} more than the pay. Lower them to fit, and the rest carries over.</p>}
        {!w.settled && w.runs.length > 0 && <p style={small}>{money(w.paid)} was already paid for this week.</p>}
        {w.settled ? (
          <div style={row}>
            <span style={{ color: OK, fontWeight: 600 }}>✓ Paid</span>
            <button style={btn} onClick={() => undoPaid(w.runs)}>Not paid yet</button>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 8 }}>
            {due.send > 0 && <button style={{ ...btn, flex: 1 }} onClick={() => copy((due.send / 100).toFixed(2), `Copied ${(due.send / 100).toFixed(2)} for ${p.name}`)}>Copy amount</button>}
            <button className="ps-main" style={{ ...btn, flex: 1 }} onClick={() => (due.net < 0 ? fit(p) : markPaid([p]))}>{due.net < 0 ? "Lower to fit" : due.send > 0 ? "Mark paid" : "Mark done"}</button>
          </div>
        )}
      </section>
    );
  };

  const move = (n) => { setToast(null); setViewDay(addDays(viewDay, n)); };
  const done = active.length - unpaid.length;
  return (
    <div style={{ fontFamily: FONT, fontSize: 16, lineHeight: 1.4, color: INK, maxWidth: 1000, margin: "0 auto", padding: "16px 16px 110px" }}>
      <style>{`
        .ps-main{background:${accent}!important;border-color:${accent}!important;color:#0a0a0a!important;font-weight:600}
        .ps-dialog{border:0;color:${INK};background:#262521;width:100%;max-width:480px;margin:auto auto 0;border-radius:16px 16px 0 0;padding:20px 16px calc(24px + env(safe-area-inset-bottom,0px));max-height:92vh;overflow:auto;font-family:${FONT}}
        .ps-dialog::backdrop{background:rgba(0,0,0,.67)}
        .ps-dialog button:focus-visible,.ps-dialog input:focus-visible,.ps button:focus-visible{outline:3px solid #fff;outline-offset:2px}
        @media(min-width:700px){.ps-dialog{margin:auto;border-radius:16px}}
      `}</style>
      <div className="ps">
        <h1 style={{ fontFamily: HEAD, fontSize: 32, fontWeight: 800, lineHeight: 1.05, margin: 0 }}>{listView ? "Pay list" : "Weekly pay"}</h1>
        <div style={{ ...row, margin: "14px 0" }}>
          <button style={{ ...btn, width: 52, fontSize: 20, padding: 0 }} aria-label="Previous week" onClick={() => move(-7)}>‹</button>
          <b style={{ fontSize: 18, textAlign: "center" }}>{week}</b>
          <button style={{ ...btn, width: 52, fontSize: 20, padding: 0 }} aria-label="Next week" onClick={() => move(7)}>›</button>
        </div>
        <p style={{ ...small, marginBottom: 12 }}>{listView
          ? "Pay each person from your bank, then mark them paid here. The app doesn’t send money."
          : `Tap a day worked${list.some((p) => p.plan.kind !== "day") ? ". For people whose pay depends on stops, enter how many" : ""}. Tap it again to change that day’s rate or clear it.`}</p>
        {!listView && !list.length && <p>Add the people you pay, then tap the days they worked.</p>}
        {listView && !active.length && <p>No days yet this week. Go back and tap the days people worked.</p>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,328px),1fr))", gap: 12 }}>
          {listView ? active.map(payCard) : list.map(dayCard)}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, margin: "14px 0" }}>
          {listView ? active.length > 0 && (
            <>
              {ready.length > 1 && <button className="ps-main" style={btn} onClick={() => markPaid(ready)}>{ready.length === unpaid.length ? "Mark all paid" : `Mark ${ready.length} people paid`}</button>}
              <button style={btn} onClick={copyList}>Copy whole list</button>
            </>
          ) : (
            <>
              {lastWeek.length > 0 && <button className="ps-main" style={btn} onClick={copyLastWeek}>Same days as last week</button>}
              <button style={btn} onClick={() => setOpen({ form: "person" })}>Add a person</button>
              <label style={{ ...small, display: "flex", alignItems: "center", gap: 8 }}>Pay week starts on
                <select value={startsOn} onChange={(e) => { const day = Number(e.target.value); setSettings((s) => ({ ...s, payWeekStart: day })); }}
                  style={{ ...btn, background: "#111" }}>
                  {DAY_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}
                </select>
              </label>
            </>
          )}
        </div>
        {!listView && others > 0 && <p style={small}>{others === 1 ? "1 active driver isn’t" : `${others} active drivers aren’t`} paid by the day{byStops ? " or by the stop" : ""}, so {others === 1 ? "they’re" : "they are"} not shown. Change the pay type in Drivers to add them.</p>}
        <div style={{ position: "fixed", left: "var(--cos-rail,0px)", right: 0, bottom: "var(--cos-nav,0px)", zIndex: 100, background: "#262521", borderTop: `1px solid ${LINE}`, padding: "12px 16px calc(12px + env(safe-area-inset-bottom,0px))" }}>
          {toast && (
            <div role="status" style={{ ...row, position: "absolute", left: 16, right: 16, bottom: "calc(100% + 10px)", maxWidth: 448, margin: "0 auto", minHeight: 56, background: INK, color: "#111", borderRadius: 10, padding: "6px 6px 6px 16px" }}>
              <span>{toast.text}</span>
              {toast.undo && <button style={{ ...btn, color: "#111", fontWeight: 600, borderColor: "#999" }} onClick={() => { toast.undo(); setToast(null); }}>Undo</button>}
            </div>
          )}
          <div style={{ ...row, maxWidth: 968, margin: "0 auto" }}>
            <div>
              <p style={small}>{active.length && !unpaid.length ? "Everyone is paid" : done ? `Left to pay, ${done} of ${active.length} paid` : "Total to pay"}</p>
              <div style={big}>{money(left)}</div>
            </div>
            <button className="ps-main" style={btn} onClick={() => { setListView(!listView); setToast(null); window.scrollTo(0, 0); }}>{listView ? "Back to days" : "Go to pay list"}</button>
          </div>
        </div>
      </div>

      {open?.form === "day" && <DayForm {...open} onClose={close}
        onSave={(v) => { editRow(open.item.id, v); close(); }}
        onClear={() => { removeRow(open.item, `Day cleared for ${open.person.name}`); close(); }} />}
      {open?.form === "stops" && <StopsForm {...open} onClose={close}
        onSave={(v) => { if (open.item) editRow(open.item.id, v); else addRow({ ...dayRow(open.person, open.date), ...v }); setToast(null); close(); }}
        onClear={() => { removeRow(open.item, `Day cleared for ${open.person.name}`); close(); }} />}
      {open?.form === "extra" && <ExtraForm {...open} onClose={close} onSave={(v) => saveExtra(open, v)}
        onRemove={open.debt && !open.canDelete ? null : () => removeExtra(open)} />}
      {open?.form === "person" && <PersonForm byStops={byStops} person={open.person} onClose={close}
        canUpdateWeek={open.person?.week.open.some((r) => isUsual(open.person, r))}
        onSave={(v) => savePerson(open.person, v)} onRemove={() => retire(open.person)} />}
      {open?.form === "copy" && (
        <Sheet title="Copy this" onClose={close}>
          <p style={small}>This phone blocked copying. Press and hold the text.</p>
          <p style={{ whiteSpace: "pre-wrap", userSelect: "all" }}>{open.text}</p>
          <button style={btn} onClick={close}>Close</button>
        </Sheet>
      )}
    </div>
  );
}
