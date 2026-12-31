// ─── spanish/index.js ────────────────────────────────────────────────────────
// Shows the app in Spanish. The rest of the code stays in English and never has to think about it.
//
// How it works:
//   1. Every page is built from pieces such as <button>Save</button>. The build turns each one into a call
//      to jsx("button", { children: "Save" }). vite.config.js points those calls at jsx-runtime.js in this
//      folder, which looks the words up here just before they go on the screen.
//   2. words.js is the list: "Save": "Guardar". {0} and {1} stand for parts that change:
//      "Pay for {0}": "Pago de {0}" turns "Pay for Sam" into "Pago de Sam".
//   3. Words that are not in the list stay in English, so nothing breaks when a page is new.
//
// Only what is SHOWN changes. What is saved, sent to the server, exported or billed to a broker stays in
// English, because the code still works with the English words.
//
// Added or changed words on a page? Run  npm run spanish  to see what still needs Spanish.
// ─────────────────────────────────────────────────────────────────────────────
import { createElement as reactCreate, Fragment, useSyncExternalStore } from "react";
import { show } from "./show.js";

const KEY = "lang"; // on this device. Not a cos_ key, so signing out keeps it.
const NEW = "lang_picked"; // picked before signing in, so it should be saved on the login next
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private window */ } };

let lang = "en", translate = null, clerkWords, asked = 0;
const listeners = new Set();

export const getLang = () => lang;
// The language to begin with: what was picked on this device, or else the language of the phone or computer.
export const firstLang = () => read(KEY) || (/^es\b/i.test(navigator.language || "") ? "es" : "en");

// The word list is only downloaded when someone uses Spanish.
export async function setLang(next) {
  const turn = ++asked;
  if (next === "es" && !translate) {
    const [{ default: words }, { makeTranslate }, clerk] = await Promise.all([
      import("./words.js"), import("./translate.js"),
      import("@clerk/localizations/es-MX").then((m) => m.esMX).catch(() => undefined), // Clerk's own sign-in boxes
    ]);
    translate = makeTranslate(words);
    clerkWords = clerk;
  }
  if (turn !== asked) return; // tapped the other one while this was loading
  lang = next === "es" ? "es" : "en";
  document.documentElement.lang = lang;
  listeners.forEach((f) => f());
}

// Saved on this device, and on the person's login so their other devices follow.
// unsafeMetadata can be changed by the person, which is fine for a language. Never use it for access.
const saveOnLogin = (user, next) => user.update({ unsafeMetadata: { ...user.unsafeMetadata, lang: next } })
  .catch((e) => console.warn("Could not save the language on the login:", e));
export async function pickLang(next, user) {
  await setLang(next);
  write(KEY, next);
  if (user) await saveOnLogin(user, next); else write(NEW, "1");
}
// After signing in: a language picked on the sign-in page wins, then the one saved on the login.
export function followLogin(user) {
  const saved = user.unsafeMetadata?.lang;
  if (read(NEW)) { write(NEW, null); if (saved !== lang) saveOnLogin(user, lang); return; }
  if ((saved === "es" || saved === "en") && saved !== lang) { write(KEY, saved); setLang(saved).catch(() => {}); }
}

// Draws the component again when the language changes, and with it everything inside.
export const useLang = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, getLang);
export const clerkLocalization = () => (lang === "es" ? clerkWords : undefined);

// For words that don't go through a page, such as alert() boxes.
export const tr = (text) => (lang === "es" && translate ? translate(text) : text);

// Used by jsx-runtime.js for every piece of a page.
export const translateProps = (type, props) => (lang === "es" && translate && (typeof type === "string" || type === Fragment) ? show(type, props, translate) : props);

// The build uses this instead of jsx() for the few pieces with {...props} before their key.
export const createElement = (type, props, ...children) => {
  if (lang !== "es" || (typeof type !== "string" && type !== Fragment)) return reactCreate(type, props, ...children);
  const { children: words, ...rest } = translateProps(type, { ...props, ...(children.length && { children }) });
  return reactCreate(type, rest, ...(Array.isArray(words) && children.length ? words : words === undefined ? [] : [words]));
};
