// ─── supabase.js ─────────────────────────────────────────────────────────────
// Company data storage. Every read and write goes through our own server
// (api/data.js), which checks the login and the company before touching the
// database. The browser never talks to the database directly.
// ─────────────────────────────────────────────────────────────────────────────

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Usage:
//   const db = makeDb(organization.id, authedFetch);
//   const all = await db.getAll();                  // { cos_drivers: [...], ... }
//   const s   = await db.getStrict("cos_settings", null);
//   await db.set("cos_drivers", updatedDrivers);
//
// Reads THROW when the server can't be reached. They never return a blank instead, because a
// blank looks the same as "no data yet", and saving that blank would erase real data.
export function makeDb(orgId, authedFetch) {
  const read = async (key) => {
    const q = `orgId=${encodeURIComponent(orgId)}${key ? `&key=${encodeURIComponent(key)}` : ""}`;
    const r = await authedFetch(`/api/data?${q}`);
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.data) throw new Error(body.error || `Error ${r.status}`);
    return body.data;
  };

  return {
    scopeId: orgId,

    // Documents hold uploaded files, so they travel separately.
    getAll: async () => {
      const [main, docs] = await Promise.all([read(), read("cos_documents")]);
      return { ...main, ...docs };
    },

    getStrict: async (key, fallback) => {
      const data = await read(key);
      return key in data ? data[key] : fallback;
    },

    // Tries three times, then tells the app so the person knows the change isn't saved.
    set: async (key, value) => {
      let message = "";
      for (let i = 0; i < 3; i++) {
        try {
          const r = await authedFetch("/api/data", { method: "POST", body: JSON.stringify({ orgId, key, value }) });
          if (r.ok) return true;
          const body = await r.json().catch(() => ({}));
          message = r.status === 413
            ? "Your uploaded files are too large to save. Remove one and try again."
            : body.error || `Error ${r.status}`;
          if (r.status < 500) break; // trying again won't help
        } catch (err) {
          message = "No connection to the server.";
        }
        await wait(1000 * (i + 1));
      }
      console.warn(`db.set(${key}):`, message);
      window.dispatchEvent(new CustomEvent("cos-save-error", { detail: message }));
      return false;
    },
  };
}
