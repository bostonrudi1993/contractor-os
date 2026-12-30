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
async function requireOrgAccess(req, orgId) {
  if (!orgId) throw httpError(400, "Missing company ID.");
  const claims = await getVerifiedClaims(req);
  const activeOrg = claims.org_id || (claims.o && claims.o.id);
  if (activeOrg === orgId) return claims.sub;
  return requireOrgMember(req, orgId);
}

// Verifies the login AND that this user is a member of the given company.
async function requireOrgMember(req, orgId, adminOnly = false) {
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
  if (adminOnly && membership.role !== "org:admin") {
    throw httpError(403, "Only the company owner can do this.");
  }
  return userId;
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

module.exports = { requireOrgMember, requireOrgAccess, requireOrgAdmin, requireUserEmail, requireAppOwner, sendError, httpError };
