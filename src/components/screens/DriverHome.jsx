import "../simple/simple.css";
import { Hero } from "../simple/Dash.jsx";
import LanguageSwitch from "../shared/LanguageSwitch.jsx";

// The only page a driver sees. Read-only, and it only ever receives that driver's own records:
// the server leaves out everything else (api/_lib/driverView.js).
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const RUN_STATUS = { assigned: "Assigned", in_progress: "In progress", completed: "Completed", issue: "Issue" };

export default function DriverHome({ segment, driver, linked, user, dispatches, payroll, hosLog, scheduleData, companyName, signOut, fmt$, fmtDate }) {
  const newestFirst = (list) => [...list].sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  // The schedule is stored by week, then by day number. Turn it into plain dates from today on.
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const shifts = Object.entries(scheduleData || {})
    .filter(([week]) => /^\d{4}-\d{2}-\d{2}$/.test(week))
    .flatMap(([week, days]) => Object.entries(days).filter(([, list]) => list.length).map(([day, list]) => {
      const [y, m, d] = week.split("-").map(Number);
      return { date: new Date(y, m - 1, d + Number(day)), route: list[0].route };
    }))
    .filter((s) => s.date >= today)
    .sort((a, b) => a.date - b.date);

  // The same bold look as the owner's pages (simple.css): the next shift is on the color block, the rest are lists.
  const section = (title, rows, empty) => (
    <section className="stack"><h2>{title}</h2><ul className="li">{rows.length ? rows : <li><div className="in dim">{empty}</div></li>}</ul></section>
  );
  const row = (key, left, right, note, tone = "") => (
    <li key={key}><div className="in"><span><strong>{left}</strong>{note && <span className="dim">{note}</span>}</span><span className={`r ${tone}`}>{right}</span></div></li>
  );
  const next = shifts[0], days = next && Math.round((next.date - today) / 864e5);

  return (
    <div className={`sx-shell ${{ fedex: "sx-fedex", amazon: "sx-amazon", usps: "sx-usps" }[segment] || ""}`} style={{ minHeight: "100vh", background: "#0a0a0a" }}>
      <main className="sx sx-page" style={{ maxWidth: 640 }}>
        <Hero title={driver ? driver.name : companyName} side={<button onClick={() => signOut()}>Sign out</button>} small
          big={next ? (days === 0 ? "You work today" : days === 1 ? "You work tomorrow" : `Next shift ${DAYS[next.date.getDay()]}`) : null}
          sub={driver && [next?.route, companyName].filter(Boolean).join(", ")}><LanguageSwitch user={user} /></Hero>
        {!driver ? (
          <div className="card"><p>{linked
            ? "Your driver record was removed or changed. Ask your company owner to link your login again."
            : "You're signed in, but your login isn't linked to a driver record yet. Ask your company owner to open Users and choose your name."}</p></div>
        ) : (
          <>
            {section("My schedule", shifts.map((s) => row(+s.date, `${DAYS[s.date.getDay()]}, ${s.date.toLocaleDateString()}`, s.route || "")), "Nothing scheduled yet.")}
            {section("My runs", newestFirst(dispatches).slice(0, 30).map((d) =>
              row(d.id, d.routeName || [d.origin, d.destination].filter(Boolean).join(" to ") || "Run", RUN_STATUS[d.status] || d.status,
                [d.date && fmtDate(d.date), d.pickupTime, d.vehicleName, d.notes].filter(Boolean).join(", "), { completed: "ok", issue: "bad" }[d.status])), "No runs assigned yet.")}
            {section("My hours", newestFirst(hosLog).slice(0, 30).map((h) =>
              row(h.id, fmtDate(h.date), `${h.hoursOnDuty || 0}h on duty`, `${h.hoursDriving || 0}h driving${h.miles ? `, ${h.miles} miles` : ""}`)), "No hours logged yet.")}
            {section("My pay", newestFirst(payroll).slice(0, 30).map((r) =>
              row(r.id, `${r.periodStart ? fmtDate(r.periodStart) : ""}${r.periodEnd ? ` to ${fmtDate(r.periodEnd)}` : ""}` || "Pay", <span className="num r24">{fmt$(r.gross)}</span>,
                r.status === "paid" ? `Paid${r.paidDate ? ` ${fmtDate(r.paidDate)}` : ""}` : "Not paid yet")), "No pay recorded yet.")}
          </>
        )}
      </main>
    </div>
  );
}
