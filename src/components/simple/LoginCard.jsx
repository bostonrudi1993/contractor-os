import { useEffect, useState } from "react";

// The Login part of a person's page. Company owner only: api/team.js refuses anyone else.
// An invite sent from here already knows which person it is for, so their login is connected
// to this record as soon as they accept.
export default function LoginCard({ d, orgId, authedFetch, saveEmail, say, openLogins }) {
  const [team, setTeam] = useState(null); // { members, invites }
  const [email, setEmail] = useState(d.email || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const call = async (url, options) => {
    const r = await authedFetch(url, options);
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error || "Something went wrong. Try again.");
    return body;
  };
  const load = async () => setTeam(await call(`/api/team?orgId=${encodeURIComponent(orgId)}`));
  const tryTo = async (work) => {
    setBusy(true); setError("");
    try { await work(); } catch (err) { setError(err.message || "Check your connection and try again."); }
    setBusy(false);
  };
  useEffect(() => { tryTo(load); }, []);

  const send = (to) => tryTo(async () => {
    const done = await call("/api/team", { method: "POST", body: JSON.stringify({ orgId, invite: { email: to, driverId: String(d.id) } }) });
    saveEmail(to);
    say(done.linked ? `${d.name} already had a login. It is connected now.` : `Invite sent to ${to}`);
    await load();
  });
  const cancel = (id) => tryTo(async () => {
    await call("/api/team", { method: "POST", body: JSON.stringify({ orgId, cancelInvite: id }) });
    say("Invite canceled. The link no longer works.");
    await load();
  });

  const gone = d.status === "terminated";
  const login = team?.members.find((m) => m.driverId === String(d.id));
  const invite = team?.invites.find((i) => i.driverId === String(d.id));
  const typed = email.trim().toLowerCase();

  const inside = () => {
    if (!team) return busy ? <p className="dim">Checking…</p> : <button onClick={() => tryTo(load)}>Try again</button>;
    if (login) return <><p>Logs in as {login.email}</p><p className={gone ? "warn" : "dim"}>{gone ? "They no longer work here but can still see their own records. To stop that, open Logins, tap Invite people, and remove them from the members list." : "Sees only their own schedule, runs, hours and pay."}</p>{gone && <button onClick={openLogins}>Open Logins</button>}</>;
    if (invite) return <><p>Invited {invite.email} on {new Date(invite.sentAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</p><p className="dim">Waiting for them to accept. If the email isn’t in their inbox, ask them to check spam.</p><div className="acts"><button disabled={busy} onClick={() => cancel(invite.id)}>Cancel invite</button>{!gone && <button disabled={busy} onClick={() => send(invite.email)}>Send again</button>}</div></>;
    if (gone) return <p className="dim">No login.</p>;
    return (
      <form noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) send(typed); }}>
        <label className="f">Email (optional)<input type="email" value={email} maxLength={254} autoComplete="off" onChange={(e) => { setEmail(e.target.value); setError(""); }} /></label>
        <p className="dim">Only needed if they should log in. They will see their own schedule, runs, hours and pay, and can’t change anything.</p>
        <button className="main" disabled={busy || !typed}>{busy ? "Sending…" : "Invite to log in"}</button>
      </form>
    );
  };
  return (
    <>
      <h2>Login</h2>
      <div className="card">{inside()}{error && <p className="bad" role="alert">{error}</p>}</div>
    </>
  );
}
