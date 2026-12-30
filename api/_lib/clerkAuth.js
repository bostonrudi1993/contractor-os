// api/_lib/clerkAuth.js
// Shared helper: confirms a request really comes from a signed-in Clerk user who
// belongs to the company (organization) they claim to act for.
// Files that start with "_" inside /api are NOT turned into endpoints by Vercel.

const { createClerkClient, verifyToken } = require("@clerk/backend");

const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Reads the "Authorization: Bearer <token>" header and verifies it with Clerk.
async function getVerifiedClaims(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw httpError(401, "Please sign in again.");

  let claims;
  try {
    const result = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    // Some versions return the claims directly, others return { data, error }.
    claims = result && result.data ? result.data : result;
  } catch (e) {
    throw httpError(401, "Your session expired. Please sign in again.");
  }

  if (!claims || !claims.sub) {
    throw httpError(401, "Your session expired. Please sign in again.");
  }
  return claims;
}

async function getVerifiedUserId(req) {
  return (await getVerifiedClaims(req)).sub;
}

// Fast check for data calls: the signed login token already names the company the user is
// working in. Only if it names a different one do we ask Clerk for the full list.
//
// Returns { userId, role, driverId }. An owner is recognised from the token alone. Everyone
// else is looked up in Clerk each time, so a role change takes effect immediately.
async function requireOrgAccess(req, orgId) {
  if (!orgId) throw httpError(400, "Missing company ID.");
  const claims = await getVerifiedClaims(req);
  const activeOrg = claims.org_id || (claims.o && claims.o.id);
  const tokenRole = claims.org_role || (claims.o && claims.o.rol);
  if (activeOrg === orgId && (tokenRole === "org:admin" || tokenRole === "admin")) {
    return { userId: claims.sub, role: "owner", driverId: "" };
  }
  const membership = await findMembership(req, orgId);
  return { userId: claims.sub, ...accessFor(membership) };
}

// Works out what a member may do. Anyone who has not been made a manager is treated as a
// driver, so a new invite never sees more than it should. Keep in step with src/App.jsx.
function accessFor(membership) {
  const meta = membership.publicMetadata || {};
  if (membership.role === "org:admin") return { role: "owner", driverId: "" };
  if (meta.role === "manager") return { role: "manager", driverId: "" };
  return { role: "driver", driverId: meta.driverId ? String(meta.driverId) : "" };
}

// Owners and managers only.
async function requireStaff(req, orgId) {
  const access = await requireOrgAccess(req, orgId);
  if (access.role === "driver") throw httpError(403, "Drivers can't do this. Ask your company owner.");
  return access;
}

// Verifies the login AND that this user is a member of the given company.
async function requireOrgMember(req, orgId, adminOnly = false) {
  const membership = await findMembership(req, orgId);
  if (adminOnly && membership.role !== "org:admin") {
    throw httpError(403, "Only the company owner can do this.");
  }
  return getVerifiedUserId(req);
}

async function findMembership(req, orgId) {
  if (!orgId) throw httpError(400, "Missing company ID.");
  const userId = await getVerifiedUserId(req);

  const res = await clerk.users.getOrganizationMembershipList({
    userId,
    limit: 100,
  });
  // Newer versions return { data, totalCount }; older ones return an array.
  const memberships = Array.isArray(res) ? res : (res && res.data) || [];
  const membership = memberships.find(
    (m) => m.organization && m.organization.id === orgId
  );
  if (!membership) throw httpError(403, "You are not a member of this company.");
  return membership;
}

// Everyone in the company.
async function listMembers(orgId) {
  const members = [];
  for (let offset = 0; ; offset += 100) {
    const page = await clerk.organizations.getOrganizationMembershipList({
      organizationId: orgId, limit: 100, offset,
    });
    members.push(...page.data);
    if (page.data.length < 100) return members;
  }
}

// Invites that nobody has accepted yet.
async function listInvites(orgId) {
  const invites = [];
  for (let offset = 0; ; offset += 100) {
    const page = await clerk.organizations.getOrganizationInvitationList({
      organizationId: orgId, status: ["pending"], limit: 100, offset,
    });
    invites.push(...page.data);
    if (page.data.length < 100) return invites;
  }
}

const requireOrgAdmin = (req, orgId) => requireOrgMember(req, orgId, true);

// The signed-in user's own email address, taken from Clerk (never from the request).
async function requireUserEmail(req) {
  const user = await clerk.users.getUser(await getVerifiedUserId(req));
  const list = user.emailAddresses || [];
  const primary = list.find((e) => e.id === user.primaryEmailAddressId) || list[0];
  if (!primary) throw httpError(400, "Your account has no email address.");
  return primary.emailAddress;
}

// Only the ContractorOS owner may see internal monitoring pages.
const OWNER_EMAILS = (process.env.OWNER_EMAILS || "bostonrudi1993@gmail.com")
  .split(",").map((e) => e.trim().toLowerCase());
async function requireAppOwner(req) {
  const email = await requireUserEmail(req);
  if (!OWNER_EMAILS.includes(email.toLowerCase())) throw httpError(403, "Owner only.");
}

function sendError(res, err) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  return res
    .status(status)
    .json({ error: err.message || "Something went wrong." });
}

module.exports = {
  clerk, accessFor, listMembers, listInvites, requireStaff, requireOrgMember, requireOrgAccess, requireOrgAdmin, requireUserEmail, requireAppOwner, sendError, httpError,
};
