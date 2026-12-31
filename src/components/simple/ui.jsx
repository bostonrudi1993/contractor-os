import { useEffect, useRef, useState } from "react";

// Small pieces shared by the simple pages. The look is in simple.css.

const PATHS = {
  today: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  people: "M12.5 8a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0M2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2.300.9 3.500 2.700 3.500 5.500",
  trucks: "M2 6h12v11H2zM14 10h4l4 4v3h-8zM9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0M19.500 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  money: "M3 6h18v12H3zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  more: "M4 7h16M4 12h16M4 17h16",
  add: "M12 5v14M5 12h14",
  fuel: "M5 21V4h9v17M3 21h13M5 10h9M14 8l4 3v7a1.500 1.500 0 0 0 3 0V9l-3-3",
  repair: "M14 7a4 4 0 0 1 5-4l-2.500 3 2 2L21.500 5.500a4 4 0 0 1-5.500 5L8 19a2 2 0 0 1-3-3l8.500-8z",
  damage: "M12 4 2.500 20h19zM12 10v5M12 17.500v.1",
  in: "M12 4v12M7 11l5 5 5-5M4 20h16",
  out: "M12 16V4M7 9l5-5 5 5M4 20h16",
  route: "M8.500 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0M20.500 6a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0M8.500 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.500",
  load: "M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8",
  check: "M5 12.500l4.500 4.500L19 7.500",
  paper: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  clock: "M20.500 12a8.500 8.500 0 1 1-17 0 8.500 8.500 0 0 1 17 0M12 7v5l3.500 2",
  chart: "M4 20h16M6.500 16v-5M12 16V5M17.500 16V9",
  phone: "M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a1.500 1.500 0 0 1-1.500 1.500C10.500 20.500 3.500 13.500 3.500 5.500A1.500 1.500 0 0 1 5 4",
  shield: "M12 3l7.500 3v5.500c0 4.500-3 7.700-7.500 9.500-4.500-1.800-7.500-5-7.500-9.500V6zM8.500 12l2.500 2.500 4.500-5",
  star: "M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1.100 5.900-5.300-2.900-5.300 2.900 1.100-5.900L3.500 9.700l5.900-.8z",
  search: "M17 10.500a6.500 6.500 0 1 1-13 0 6.500 6.500 0 0 1 13 0M15.500 15.500L21 21",
  spark: "M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z",
  advance: "M20.500 12a8.500 8.500 0 1 1-17 0 8.500 8.500 0 0 1 17 0M12 7v10M14.500 9c-1-1-5-1-5 1s5 1.500 5 3.500-4 2-5 1",
};
export const Icon = ({ name }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;

// "$1,250.50" → 1250.5. Empty → null. Anything that is not a plain number → NaN.
export const readNumber = (text) => {
  const t = String(text ?? "").replace(/[$,\s]/g, "");
  return t === "" ? null : /^\d+(\.\d{1,2})?$/.test(t) ? parseFloat(t) : NaN;
};

// The same for pay per stop or per package, which can have up to four decimals, such as 1.725.
export const readRate = (text) => {
  const t = String(text ?? "").replace(/[$,\s]/g, "");
  return t === "" ? null : /^(\d+\.?\d{0,4}|\.\d{1,4})$/.test(t) ? parseFloat(t) : NaN;
};

export const Text = ({ name, label, value = "", ...rest }) => (
  <label className="f">{label}<input name={name} defaultValue={value ?? ""} autoComplete="off" {...rest} /></label>
);
export const Num = (props) => <Text inputMode="decimal" {...props} />;

// options = [[value, label, small text]]
export const Choice = ({ name, label, options, value = [], many, onPick }) => (
  <fieldset>
    <legend>{label}</legend>
    {options.map(([v, text, small]) => (
      <label key={v}>
        <input type={many ? "checkbox" : "radio"} name={name} value={v} defaultChecked={value.map(String).includes(String(v))} onChange={onPick && (() => onPick(String(v)))} />
        <span>{text}{small && <small>{small}</small>}</span>
      </label>
    ))}
  </fieldset>
);

// The panel that slides up. onSave gets the typed values and returns an error message, or nothing when it saved.
export function Sheet({ title, save = "Save", cancel = "Cancel", onSave, onClose, children }) {
  const ref = useRef(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    if (!onSave || busy) return;
    const f = new FormData(e.target);
    setBusy(true);
    const message = await onSave({ get: (n) => String(f.get(n) ?? "").trim(), num: (n) => readNumber(f.get(n)), rate: (n) => readRate(f.get(n)), all: (n) => f.getAll(n), file: (n) => (f.get(n)?.size ? f.get(n) : null) });
    if (message) { setError(message); setBusy(false); } else onClose();
  };
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose}>
      <form noValidate onSubmit={submit}>
        <h2>{title}</h2>
        {children}
        {error && <p className="bad" role="alert">{error}</p>}
        <div className="acts">
          <button type="button" onClick={onClose}>{cancel}</button>
          {onSave && <button className="main" disabled={busy}>{busy ? "Saving…" : save}</button>}
        </div>
      </form>
    </dialog>
  );
}
