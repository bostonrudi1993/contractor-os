// api/data.js
// The ONLY way the app reads or writes company data.
//   GET  /api/data?orgId=org_x                  → every key except documents: { data: {key: value} }
//   GET  /api/data?orgId=org_x&key=cos_drivers  → one key
//   POST /api/data  { orgId, key, value }       → save one key
//   DELETE /api/data { orgId }             → erase the company's data (company owner only)
//
// SECURITY: before this file existed, the browser talked to the database directly with a
// public key and simply said which company it was. Now the server checks the Clerk login,
// confirms this user belongs to this company, and only then touches that company's rows.

const { createClient } = require("@supabase/supabase-js");
const { requireOrgAccess, requireOrgAdmin, sendError, httpError } = require("./_lib/clerkAuth");

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const KEY_PATTERN = /^cos_[a-z_]{1,60}$/;
// Uploaded files can be large, so they are fetched on their own (Vercel caps responses at 4.5 MB).
const LARGE_KEY = "cos_documents";

module.exports = async function handler(req, res) {
  try {
    res.setHeader("Cache-Control", "no-store");

    if (req.method === "GET") {
      const { orgId, key } = req.query || {};
      await requireOrgAccess(req, orgId);
      if (key && !KEY_PATTERN.test(key)) throw httpError(400, "Unknown data type.");

      let query = supabase.from("cos_data").select("data_key, data_value").eq("user_id", orgId);
      query = key ? query.eq("data_key", key) : query.neq("data_key", LARGE_KEY);
      const { data, error } = await query;
      if (error) throw error;

      const out = {};
      (data || []).forEach((row) => { out[row.data_key] = row.data_value; });
      return res.status(200).json({ data: out });
    }

    if (req.method === "POST") {
      const { orgId, key, value } = req.body || {};
      await requireOrgAccess(req, orgId);
      if (!KEY_PATTERN.test(key || "")) throw httpError(400, "Unknown data type.");
      if (value === undefined) throw httpError(400, "Nothing to save.");

      const { error } = await supabase
        .from("cos_data")
        .upsert({ user_id: orgId, data_key: key, data_value: value }, { onConflict: "user_id,data_key" });
      if (error) throw error;
      return res.status(200).json({ saved: true });
    }

    if (req.method === "DELETE") {
      const { orgId } = req.body || {};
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
