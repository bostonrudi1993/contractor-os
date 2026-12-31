import { pickLang, useLang } from "../../spanish/index.js";

// English / Español. Each person picks their own. dark is for the pages with the older look.
export default function LanguageSwitch({ user, dark }) {
  const lang = useLang();
  const pick = (next) => pickLang(next, user).catch(() => alert("Spanish could not be loaded. Check your connection and try again."));
  const look = (on) => (dark ? { background: on ? "#e8e4d8" : "transparent", color: on ? "#111" : "#b3aea2", border: "none", borderRadius: 6, minHeight: 40, padding: "4px 18px", fontSize: 15, cursor: "pointer", fontFamily: "Barlow,system-ui,sans-serif" } : undefined);
  return (
    <div className="seg" role="group" aria-label="Language" style={dark && { display: "inline-flex", background: "#111", border: "1px solid #2a2a2a", borderRadius: 8, padding: 3, gap: 3 }}>
      {[["en", "English"], ["es", "Español"]].map(([id, name]) => (
        <button key={id} type="button" lang={id} translate="no" aria-pressed={lang === id} onClick={() => pick(id)} style={look(lang === id)}>{name}</button>
      ))}
    </div>
  );
}
