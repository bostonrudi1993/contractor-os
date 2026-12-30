// api/team.js
// Who is on the team and what each person may do. Company owner only.
//   GET  /api/team?orgId=org_x                      → { members: [{userId, name, email, role, driverId}] }
//   POST /api/team  { orgId, userId, role, driverId } → role is "manager" or "driver"
//
// The role is stored in Clerk on the person's membership, where only this server can change it.

const { clerk, accessFor, listMembers, requireOrgAdmin, sendError, httpError } = require("./_lib/clerkAuth");

module.exports = async function handler(req, res) {
  try {
    res.setHeader("Cache-Control", "no-store");

    if (req.method === "GET") {
      const { orgId } = req.query || {};
      await requireOrgAdmin(req, orgId);
      const members = (await listMembers(orgId)).map((m) => {
        const person = m.publicUserData || {};
        return {
          userId: person.userId,
          email: person.identifier || "",
          name: [person.firstName, person.lastName].filter(Boolean).join(" "),
          ...accessFor(m),
        };
      });
      return res.status(200).json({ members });
    }

    if (req.method === "POST") {
      const { orgId, userId, role, driverId } = req.body || {};
      await requireOrgAdmin(req, orgId);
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
