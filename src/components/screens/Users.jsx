import { useState, useEffect } from "react";

// Users screen (company owner only). Roles are stored by the server in Clerk, see api/team.js.
export default function Users({ S, accent, organization, drivers, authedFetch, setShowOrgProfile, showOrgProfile, signOut }) {
  const [members, setMembers] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");

  const load = async () => {
    try {
      const r = await authedFetch(`/api/team?orgId=${encodeURIComponent(organization.id)}`);
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      setMembers(body.members);
      setError("");
    } catch (err) {
      setError(err.message || "Could not load your team.");
    }
  };
  // Also reload after the invite window closes.
  useEffect(() => { if (!showOrgProfile) load(); }, [organization.id, showOrgProfile]);

  const change = async (member, role, driverId) => {
    setSaving(member.userId);
    try {
      const r = await authedFetch("/api/team", { method: "POST", body: JSON.stringify({ orgId: organization.id, userId: member.userId, role, driverId }) });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      setMembers((list) => list.map((m) => (m.userId === member.userId ? { ...m, role, driverId: role === "driver" ? driverId : "" } : m)));
      setError("");
    } catch (err) {
      setError(err.message || "Could not save this change.");
    }
    setSaving("");
  };

  const roles = [
    ["👑 Owner", "Everything, including billing and this page.", "#f59e0b"],
    ["🏢 Manager", "Can view and edit all records, including payroll and finance. Can't open Users or the Lender Report.", "#8888cc"],
    ["🚛 Driver", "Sees only their own schedule, runs, hours and pay. Can't change anything.", "#22c55e"],
  ];

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 24, animation: "fadeUp 0.3s ease" }}>
      <div style={{ maxWidth: 700, margin: "0 auto" }}>
        <div style={{ ...S.section, marginBottom: 4 }}>USERS & ROLES</div>
        <p style={{ fontSize: 11, color: "#999", marginBottom: 16, lineHeight: 1.8 }}>Each person signs in with their own account and only sees your company's data.</p>

        <div style={{ ...S.card, marginBottom: 20, background: "#0a0a14", border: "1px solid #1a1a3a" }}>
          {roles.map(([name, text, color]) => (
            <div key={name} style={{ display: "flex", gap: 12, padding: "8px 0", borderBottom: "1px solid #1a1a2a" }}>
              <div style={{ fontSize: 13, color, fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, width: 100, flexShrink: 0 }}>{name}</div>
              <div style={{ fontSize: 11, color: "#999" }}>{text}</div>
            </div>
          ))}
          <ol style={{ margin: "12px 0 0", paddingLeft: 18, fontSize: 11, color: "#aaa", lineHeight: 1.8 }}>
            <li>For a driver or helper, open their page in People, enter their email and choose "Invite to log in". Their login is connected to their record for you.</li>
            <li>For a manager, click "Invite people" here and enter their email. Everyone invited here starts as a Driver with nothing to see.</li>
            <li>Once the manager has joined, change them to Manager below.</li>
          </ol>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: 10, color: "#999", letterSpacing: "0.2em", textTransform: "uppercase" }}>{organization.name}{members ? ` (${members.length})` : ""}</div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={() => signOut()} style={{ ...S.ghost, fontSize: 10 }}>Sign Out</button>
            <button className="hov" onClick={() => setShowOrgProfile(true)} style={S.btn}>Invite people</button>
          </div>
        </div>

        {error && <div role="alert" style={{ ...S.card, borderColor: "#ef4444", color: "#fca5a5", fontSize: 12, marginBottom: 12 }}>{error} <button onClick={load} style={{ ...S.ghost, padding: "4px 10px", marginLeft: 8 }}>Try again</button></div>}
        {!members && !error && <div style={{ fontSize: 12, color: "#999" }}>Loading your team...</div>}

        {(members || []).map((m) => (
          <div key={m.userId} style={{ ...S.card, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 15, fontWeight: 700, color: "#e8e4d8" }}>{m.name || m.email}</div>
              {m.name && <div style={{ fontSize: 10, color: "#999" }}>{m.email}</div>}
            </div>
            {m.role === "owner" ? <div style={{ fontSize: 11, color: accent }}>Owner</div> : (
              <>
                <select aria-label={`Role for ${m.email}`} disabled={saving === m.userId} value={m.role} onChange={(e) => change(m, e.target.value, "")} style={{ ...S.input, width: 120 }}>
                  <option value="driver">Driver</option>
                  <option value="manager">Manager</option>
                </select>
                {m.role === "driver" && (
                  <select aria-label={`Driver record for ${m.email}`} disabled={saving === m.userId} value={m.driverId} onChange={(e) => change(m, "driver", e.target.value)} style={{ ...S.input, width: 190 }}>
                    <option value="">Not linked yet</option>
                    {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
