// The only page a driver sees. Read-only, and it only ever receives that driver's own records:
// the server leaves out everything else (api/_lib/driverView.js).
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const RUN_STATUS = { assigned: "Assigned", in_progress: "In progress", completed: "Completed", issue: "Issue" };

export default function DriverHome({ S, accent, driver, linked, dispatches, payroll, hosLog, scheduleData, companyName, signOut, fmt$, fmtDate }) {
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

  const section = (title, rows, empty) => (
    <div style={{ ...S.card, marginBottom: 16 }}>
      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 18, fontWeight: 700, color: "#e8e4d8", marginBottom: 10 }}>{title}</div>
      {rows.length ? rows : <div style={{ fontSize: 12, color: "#999" }}>{empty}</div>}
    </div>
  );
  const row = (key, left, right, note) => (
    <div key={key} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderTop: "1px solid #1e1e1e", fontSize: 12, color: "#e8e4d8" }}>
      <div><div>{left}</div>{note && <div style={{ fontSize: 11, color: "#999", marginTop: 2 }}>{note}</div>}</div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>{right}</div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#0a0a0a", fontFamily: "'DM Mono',monospace" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Barlow+Condensed:wght@600;700;800&display=swap'); *{box-sizing:border-box;margin:0;padding:0}`}</style>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <div>
            <div style={S.section}>{driver ? driver.name : companyName}</div>
            {driver && <div style={{ fontSize: 11, color: "#999" }}>{companyName}</div>}
          </div>
          <button onClick={() => signOut()} style={{ ...S.ghost, color: "#aaa" }}>Sign out</button>
        </div>

        {!driver ? (
          <div style={{ ...S.card, borderColor: accent, fontSize: 13, color: "#e8e4d8", lineHeight: 1.7 }}>
            {linked
              ? "Your driver record was removed or changed. Ask your company owner to link your login again."
              : "You're signed in, but your login isn't linked to a driver record yet. Ask your company owner to open Users and choose your name."}
          </div>
        ) : (
          <>
            {section("My schedule", shifts.map((s) => row(+s.date, `${DAYS[s.date.getDay()]}, ${s.date.toLocaleDateString()}`, s.route || "")), "Nothing scheduled yet.")}
            {section("My runs", newestFirst(dispatches).slice(0, 30).map((d) =>
              row(d.id, d.routeName || [d.origin, d.destination].filter(Boolean).join(" to ") || "Run", RUN_STATUS[d.status] || d.status,
                [d.date && fmtDate(d.date), d.pickupTime, d.vehicleName, d.notes].filter(Boolean).join(" · "))), "No runs assigned yet.")}
            {section("My hours", newestFirst(hosLog).slice(0, 30).map((h) =>
              row(h.id, fmtDate(h.date), `${h.hoursOnDuty || 0}h on duty`, `${h.hoursDriving || 0}h driving${h.miles ? ` · ${h.miles} miles` : ""}`)), "No hours logged yet.")}
            {section("My pay", newestFirst(payroll).slice(0, 30).map((r) =>
              row(r.id, `${r.periodStart ? fmtDate(r.periodStart) : ""}${r.periodEnd ? ` to ${fmtDate(r.periodEnd)}` : ""}` || "Pay", fmt$(r.gross),
                r.status === "paid" ? `Paid${r.paidDate ? ` ${fmtDate(r.paidDate)}` : ""}` : "Not paid yet")), "No pay recorded yet.")}
          </>
        )}
      </div>
    </div>
  );
}
