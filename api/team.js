// api/team.js
// Who is on the team and what each person may do. Company owner only.
//   GET  /api/team?orgId=org_x                      → { members: [{userId, name, email, role, driverId}], invites: [{id, email, driverId, sentAt}] }
//   POST /api/team  { orgId, userId, role, driverId } → role is "manager" or "driver"
//   POST /api/team  { orgId, invite: {email, driverId} } → emails a login invite for that driver record
//   POST /api/team  { orgId, cancelInvite: id }          → the link in that invite stops working
//
// The role is stored in Clerk on the person's membership, where only this server can change it.
// An invite carries the role and driver record too, and Clerk copies them to the membership when
// the person accepts. So a driver's login is connected to their record from the first sign-in.

const { clerk, accessFor, listMembers, listInvites, requireOrgAdmin, sendError, httpError } = require("./_lib/clerkAuth");

const ALLOWED_ORIGINS = ["https://contractoroshub.com", "https://www.contractoroshub.com"];
const lower = (text) => String(text || "").trim().toLowerCase();
const emailOf = (member) => lower((member.publicUserData || {}).identifier);

async function inviteDriver(req, orgId, inviterUserId, invite) {
  const email = lower(invite.email);
  const driverId = invite.driverId ? String(invite.driverId) : "";
  if (!driverId) throw httpError(400, "Missing person.");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, "Enter a full email, such as sam@example.com.");
  const publicMetadata = { role: "driver", driverId };

  const [members, invites] = await Promise.all([listMembers(orgId), listInvites(orgId)]);
  const linked = members.find((m) => accessFor(m).driverId === driverId);
  if (linked) throw httpError(409, `This person can already log in as ${emailOf(linked)}.`);

  // Someone who already joined doesn't need an invite, only the connection.
  const member = members.find((m) => emailOf(m) === email);
  if (member) {
    const access = accessFor(member);
    if (access.role !== "driver") throw httpError(409, `That email already logs in as ${access.role === "owner" ? "an owner" : "a manager"}.`);
    if (access.driverId) throw httpError(409, "That email is already connected to someone else in People.");
    await clerk.organizations.updateOrganizationMembershipMetadata({ organizationId: orgId, userId: member.publicUserData.userId, publicMetadata });
    return { linked: true };
  }

  const sameEmail = invites.find((i) => lower(i.emailAddress) === email);
  if (sameEmail && sameEmail.role === "org:admin") throw httpError(409, "That email is already invited as an owner.");
  const otherId = sameEmail && (sameEmail.publicMetadata || {}).driverId;
  if (otherId && String(otherId) !== driverId) throw httpError(409, "That email is already invited for someone else in People.");

  // Sending again, or to a corrected email: the older link must stop working.
  for (const old of invites.filter((i) => i === sameEmail || String((i.publicMetadata || {}).driverId || "") === driverId)) {
    await clerk.organizations.revokeOrganizationInvitation({ organizationId: orgId, invitationId: old.id, requestingUserId: inviterUserId });
  }
  const origin = ALLOWED_ORIGINS.includes(req.headers.origin) ? req.headers.origin : ALLOWED_ORIGINS[0];
  await clerk.organizations.createOrganizationInvitation({
    organizationId: orgId, emailAddress: email, role: "org:member", inviterUserId, publicMetadata, redirectUrl: `${origin}/app`,
  });
  return { invited: true };
}

// Clerk's own errors say only "Unprocessable Entity" on the outside. The reason is inside.
function plainClerkError(err) {
  const inside = err && Array.isArray(err.errors) && err.errors[0];
  if (!inside) return err;
  console.error(err);
  if (/quota|limit_exceeded/.test(inside.code || "")) return httpError(409, "Your company has reached its limit for logins. Remove one in Logins, or ask ContractorOS to raise the limit.");
  if (err.status === 429) return httpError(429, "Too many invites at once. Wait a minute, then try again.");
  return httpError(400, inside.longMessage || inside.message || "The invite could not be sent.");
}

module.exports = async function handler(req, res) {
  try {
    res.setHeader("Cache-Control", "no-store");

    if (req.method === "GET") {
      const { orgId } = req.query || {};
      await requireOrgAdmin(req, orgId);
      const [memberList, inviteList] = await Promise.all([listMembers(orgId), listInvites(orgId)]);
      const invites = inviteList.map((i) => ({ id: i.id, email: i.emailAddress, driverId: String((i.publicMetadata || {}).driverId || ""), sentAt: i.createdAt }));
      const members = memberList.map((m) => {
        const person = m.publicUserData || {};
        return {
          userId: person.userId,
          email: person.identifier || "",
          name: [person.firstName, person.lastName].filter(Boolean).join(" "),
          ...accessFor(m),
        };
      });
      return res.status(200).json({ members, invites });
    }

    if (req.method === "POST") {
      const { orgId, userId, role, driverId, invite, cancelInvite } = req.body || {};
      const ownerId = await requireOrgAdmin(req, orgId);
      if (invite || cancelInvite) {
        try {
          if (invite) return res.status(200).json(await inviteDriver(req, orgId, ownerId, invite));
          await clerk.organizations.revokeOrganizationInvitation({ organizationId: orgId, invitationId: String(cancelInvite), requestingUserId: ownerId });
          return res.status(200).json({ canceled: true });
        } catch (err) {
          throw plainClerkError(err);
        }
      }
      if (!userId) throw httpError(400, "Missing person.");
      if (!["manager", "driver"].includes(role)) throw httpError(400, "Choose manager or driver.");
      await clerk.organizations.updateOrganizationMembershipMetadata({
        organizationId: orgId,
        userId,
        publicMetadata: { role, driverId: role === "driver" && driverId ? String(driverId) : null },
      });
      return res.status(200).json({ saved: true });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return sendError(res, err);
  }
};
