// ─── supabase.js ─────────────────────────────────────────────────────────────
// Company data storage. Every read and write goes through our own server
// (api/data.js), which checks the login and the company before touching the
// database. The browser never talks to the database directly.
//
// Two people can work at the same time. Each save says which version it started from. If
// someone else saved first, the server refuses and sends their version back. We combine both
// (src/merge.js), save the result, and show it on screen.
// ─────────────────────────────────────────────────────────────────────────────
import { merge, same } from "./merge.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

// What this browser knows about each kind of data. Keep one of these per open company (useRef).
//   base     = last version known to be on the server
//   versions = its fingerprint
//   local    = what is on screen now
//   queue    = saves run one at a time per key
//   onMerged = called with (key, update) when someone else's changes must be shown
export const makeSync = () => ({ base: {}, versions: {}, local: {}, queue: {}, onMerged: () => {} });

// Reads THROW when the server can't be reached. They never return a blank instead, because a
// blank looks the same as "no data yet", and saving that blank would erase real data.
export function makeDb(orgId, authedFetch, sync) {
  const read = async (key) => {
    const q = `orgId=${encodeURIComponent(orgId)}${key ? `&key=${encodeURIComponent(key)}` : ""}`;
    const r = await authedFetch(`/api/data?${q}`);
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.data) throw new Error(body.error || `Error ${r.status}`);
    return { data: body.data, versions: body.versions || {} };
  };
  const remember = (key, value, version) => {
    sync.base[key] = copy(value);
    sync.versions[key] = version ?? null;
  };
  const failed = (key, message) => {
    console.warn(`Saving ${key}:`, message);
    window.dispatchEvent(new CustomEvent("cos-save-error", { detail: message }));
    return false;
  };

  const post = async (key, value, version) => {
    let message = "";
    for (let i = 0; i < 3; i++) {
      try {
        const r = await authedFetch("/api/data", { method: "POST", body: JSON.stringify({ orgId, key, value, version }) });
        const body = await r.json().catch(() => ({}));
        if (r.ok || body.conflict) return body;
        message = r.status === 413 ? "It is too large to save." : body.error || `Error ${r.status}`;
        if (r.status < 500) break; // trying again won't help
      } catch {
        message = "No connection to the server.";
      }
      await wait(1000 * (i + 1));
    }
    return { failed: message };
  };

  const saveNow = async (key) => {
    const sent = copy(sync.local[key]);
    if (same(sent, sync.base[key])) return true;
    let value = sent;
    for (let i = 0; i < 6; i++) {
      const result = await post(key, value, sync.versions[key] ?? null);
      if (result.failed) return failed(key, result.failed);
      if (result.conflict) {
        value = copy(merge(sync.base[key], value, result.value));
        remember(key, result.value, result.version);
        continue;
      }
      remember(key, value, result.version);
      if (!same(sent, value)) {
        // Keep anything typed while the save was running, and add the other person's changes.
        const update = (now) => merge(sent, now, value);
        sync.local[key] = update(sync.local[key]);
        sync.onMerged(key, update);
      }
      return true;
    }
    return failed(key, "Someone else is changing the same data. Try again in a moment.");
  };

  return {
    // Uploaded files travel separately (see saveFile). cos_documents may still hold older ones.
    getAll: async () => {
      const [main, docs] = await Promise.all([read(), read("cos_documents")]);
      const data = { ...main.data, ...docs.data };
      const versions = { ...main.versions, ...docs.versions };
      Object.keys(data).forEach((key) => {
        if (key !== "cos_settings") remember(key, data[key], versions[key]); // settings load through getStrict
      });
      return data;
    },

    getStrict: async (key, fallback) => {
      const { data, versions } = await read(key);
      remember(key, data[key], versions[key]);
      return key in data ? data[key] : fallback;
    },

    // Say what is on screen, then ask for it to be saved.
    setLocal: (key, value) => { sync.local[key] = value; },
    base: (key) => sync.base[key],
    save: (key) => {
      const run = () => saveNow(key);
      sync.queue[key] = (sync.queue[key] || Promise.resolve()).then(run, run);
      return sync.queue[key];
    },

    // Each uploaded file has its own row, so files don't add up to one save that is too large.
    saveFile: async (id, dataUrl) => {
      const result = await post(`cos_file_${id}`, dataUrl, null);
      if (!result.failed && !result.conflict) return true;
      if (result.conflict && result.value === dataUrl) return true; // already uploaded
      return failed(`file ${id}`, result.failed || "This file already exists.");
    },
    getFile: async (id) => {
      const key = `cos_file_${id}`;
      const { data } = await read(key);
      if (!data[key]) throw new Error("This file is no longer stored.");
      return data[key];
    },
    deleteFile: (id) =>
      authedFetch("/api/data", { method: "DELETE", body: JSON.stringify({ orgId, key: `cos_file_${id}` }) }).catch(() => {}),
  };
}
