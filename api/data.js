// api/data.js
// The ONLY way the app reads or writes company data.
//   GET  /api/data?orgId=org_x                  → every key except documents and files: { data: {key: value} }
//   GET  /api/data?orgId=org_x&key=cos_drivers  → one key
//        Both also return versions: { key: fingerprint of the value }.
//   POST /api/data  { orgId, key, value, version } → save one key
//        version = the fingerprint this browser last saw (null if there was no value).
//        If someone else saved in between, nothing is written: 409 + their value, and the
//        browser combines the two and tries again (see src/supabase.js).
//   DELETE /api/data { orgId, key }        → remove one uploaded file
//   DELETE /api/data { orgId }             → erase the company's data (company owner only)
//
// SECURITY: before this file existed, the browser talked to the database directly with a
// public key and simply said which company it was. Now the server checks the Clerk login,
// confirms this user belongs to this company, and only then touches that company's rows.

const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { driverView } = require("./_lib/driverView");
const { requireOrgAccess, requireStaff, requireOrgAdmin, sendError, httpError } = require("./_lib/clerkAuth");

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const FILE_PATTERN = /^cos_file_\d{1,20}$/; // one uploaded file each
const KEY_PATTERN = /^cos_([a-z_]{1,60}|file_\d{1,20})$/;
// Files can be large, so they are fetched on their own (Vercel caps requests at 4.5 MB).
// Older ones are inside cos_documents. New ones have a cos_file_... row each.
const LARGE_KEY = "cos_documents";

// The same data always gives the same fingerprint, whatever order the database returns fields in.
const sorted = (v) => Array.isArray(v) ? v.map(sorted)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]))
  : v;
const fingerprint = (value) => value === undefined ? null
  : crypto.createHash("sha256").update(JSON.stringify(sorted(value))).digest("hex");

module.exports = async function handler(req, res) {
  try {
    res.setHeader("Cache-Control", "no-store");

    if (req.method === "GET") {
      const { orgId, key } = req.query || {};
      const access = await requireOrgAccess(req, orgId);
      if (key && !KEY_PATTERN.test(key)) throw httpError(400, "Unknown data type.");

      let query = supabase.from("cos_data").select("data_key, data_value").eq("user_id", orgId);
      query = key ? query.eq("data_key", key) : query.neq("data_key", LARGE_KEY).not("data_key", "like", "cos_file_%");
      const { data, error } = await query;
      if (error) throw error;

      let out = {};
      (data || []).forEach((row) => { out[row.data_key] = row.data_value; });
      if (access.role === "driver") out = driverView(out, access.driverId);
      const versions = {};
      Object.keys(out).forEach((k) => { versions[k] = fingerprint(out[k]); });
      return res.status(200).json({ data: out, versions });
    }

    if (req.method === "POST") {
      const { orgId, key, value, version } = req.body || {};
      await requireStaff(req, orgId);
      if (!KEY_PATTERN.test(key || "")) throw httpError(400, "Unknown data type.");
      if (value === undefined) throw httpError(400, "Nothing to save.");

      // An open page from before this check existed doesn't send a version.
      if (version === undefined) throw httpError(409, "ContractorOS was updated. Refresh the page, then make your change again.");

      const { data: row, error: readError } = await supabase.from("cos_data")
        .select("data_value").eq("user_id", orgId).eq("data_key", key).maybeSingle();
      if (readError) throw readError;
      const current = row ? row.data_value : undefined;
      if (fingerprint(current) !== version) {
        return res.status(409).json({ conflict: true, value: current, version: fingerprint(current) });
      }

      const { error } = await supabase
        .from("cos_data")
        .upsert({ user_id: orgId, data_key: key, data_value: value }, { onConflict: "user_id,data_key" });
      if (error) throw error;
      return res.status(200).json({ saved: true, version: fingerprint(value) });
    }

    if (req.method === "DELETE") {
      const { orgId, key } = req.body || {};
      if (key !== undefined) {
        await requireStaff(req, orgId);
        if (!FILE_PATTERN.test(key)) throw httpError(400, "Only uploaded files can be removed this way.");
        const { error } = await supabase.from("cos_data").delete().eq("user_id", orgId).eq("data_key", key);
        if (error) throw error;
        return res.status(200).json({ deleted: true });
      }
      await requireOrgAdmin(req, orgId);
      const { error } = await supabase.from("cos_data").delete().eq("user_id", orgId);
      if (error) throw error;
      return res.status(200).json({ deleted: true });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return sendError(res, err);
  }
};
