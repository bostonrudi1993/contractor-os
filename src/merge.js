// ─── merge.js ────────────────────────────────────────────────────────────────
// Combines two people's changes to the same data, the way Git merges branches:
//   base   = what both people started from
//   mine   = this browser's version
//   theirs = what someone else saved in the meantime
// A change made by only one person is kept. If both changed the same field, mine wins.
// If one deleted a record the other was editing, the edited record is kept.
// ─────────────────────────────────────────────────────────────────────────────

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const sorted = (v) => Array.isArray(v) ? v.map(sorted)
  : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]))
  : v;
const text = (v) => JSON.stringify(sorted(v));
export const same = (a, b) => a === b || text(a) === text(b);

// List items are matched by their id, or by their full contents when they have none.
function byKey(list) {
  const seen = {};
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach((item) => {
    const k = isObj(item) && item.id != null ? `id:${item.id}` : text(item);
    seen[k] = (seen[k] || 0) + 1;
    map.set(`${k}#${seen[k]}`, item);
  });
  return map;
}

function mergeLists(base, mine, theirs) {
  const b = byKey(base), m = byKey(mine), t = byKey(theirs);
  const pick = (k) => merge(b.get(k), m.get(k), t.get(k));
  const added = [...t.keys()].filter((k) => !m.has(k)).map(pick);
  const kept = [...m.keys()].map(pick);
  // The app puts new records first, so records added by someone else go first too.
  return [...added, ...kept].filter((item) => item !== undefined);
}

export function merge(base, mine, theirs) {
  if (same(mine, theirs) || same(base, theirs)) return mine;
  if (same(base, mine)) return theirs;
  if (mine === undefined) return theirs;
  if (theirs === undefined && !Array.isArray(mine)) return mine;
  if (Array.isArray(mine) && (Array.isArray(theirs) || theirs === undefined)) return mergeLists(base, mine, theirs);
  if (isObj(mine) && isObj(theirs)) {
    const out = {};
    new Set([...Object.keys(theirs), ...Object.keys(mine)]).forEach((k) => {
      const v = merge(isObj(base) ? base[k] : undefined, mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  return mine;
}
