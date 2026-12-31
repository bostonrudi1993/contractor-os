import { useEffect, useLayoutEffect, useRef, useState } from "react";

// The walkthrough of the bottom menu, shown once on a phone the first time someone signs in.
// It opens each page behind a dark layer, lights up its button and says what the page is for.
// While Today is still empty, the last step leads into the set-up steps there (setupSteps.js).
// Whether someone has seen it is saved on their login (App.jsx), not on the company, so each
// person gets it once. "Show me around" under More plays it again.

// The menu is only at the bottom below this width. Keep in step with simple.css.
const BOTTOM_MENU = "(max-width: 899px)";
export const hasBottomMenu = () => window.matchMedia(BOTTOM_MENU).matches;

const TODAY = {
  lastmile: "See who is on each truck. When a truck is finished for the day, mark it Done here.",
  fedex: "See each route and who is driving it. When a route is finished, mark it Done here.",
  amazon: "See each route and who is driving it. When a route is finished, mark it Done here.",
  usps: "See each trip and who is driving it. Log when it leaves and when it arrives.",
  otr: "See the load you are on now and what comes next.",
};

// What each step says. A step for a page this person can't open is left out.
export function tourSteps({ segment, locked, vans, nextStep, empty }) {
  const otr = segment === "otr";
  // The dashboard only shows what this person may open, so the walkthrough only names that.
  const shown = [
    !locked("money") && "the money that came in this week",
    otr ? !locked("loads") && "what brokers owe you" : !locked("payroll") && "the crew pay you owe",
    !locked(otr ? "loads" : "dispatch") && { lastmile: "how far your trucks are", usps: "how far your trips are", otr: "your load on the road" }[segment] || (!otr && !locked("dispatch") && "how far your routes are"),
    "what needs attention",
  ].filter(Boolean);
  const list = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : shown[0];
  return [
    ["dashboard", "Today", locked(otr ? "loads" : "dispatch") ? "Start here each day. It shows what needs your attention, such as papers about to run out." : `Start here each day. ${TODAY[segment]}`],
    ["dash", "Your dashboard", `The top of Today shows ${list}. ${empty ? "It fills in as you add your information." : "Tap a number to see more."}`],
    otr ? ["loads", "Loads", "Check a load before you take it, book it, and follow it until the broker pays."]
      : ["people", "People", "Everyone who works for you, with their pay and papers. Tap a name to open it."],
    ["trucks", "Trucks", "Miles, service, papers and costs for each truck. Tap a truck to open it."],
    ["money", "Money", "What came in, what went out and what is left over."],
    ["more", "More", "Everything else is here, such as deadlines, files and settings."],
    ["add", "Add", "Tap this to log fuel, a repair or another cost. It is on every page in this menu."],
    nextStep && ["setup", "Fill in Today", `Today shows more once these steps are done. The first one is: ${nextStep.title.charAt(0).toLowerCase()}${nextStep.title.slice(1)}.`],
  ].filter((x) => x && (["add", "setup", "dash"].includes(x[0]) || !locked(x[0]))).map(([id, title, text]) => ({ id, title: vans(title), text: vans(text) }));
}

export default function PhoneTour({ steps, go, onClose, onNoMenu }) {
  const ref = useRef(null), card = useRef(null), start = useRef(false);
  const [n, setN] = useState(0);
  const [box, setBox] = useState(null); // where the lit button is on screen
  const step = steps[n], last = n === steps.length - 1;

  useEffect(() => { if (!ref.current.open) ref.current.showModal(); card.current?.focus(); }, []);
  // The last steps go back to Today, so that is where the tour ends.
  const setup = step.id === "setup", dash = step.id === "dash", onPage = setup || dash; // onPage: lights up part of the page, not a menu button
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    go(step.id === "add" || onPage ? "dashboard" : step.id);
    if (dash) requestAnimationFrame(() => window.scrollTo(0, 0));
    if (setup) requestAnimationFrame(() => {
      const b = document.querySelector('[data-tour="setup"]');
      if (b) window.scrollBy(0, b.getBoundingClientRect().top - Math.min(240, window.innerHeight / 3));
    });
  }, [step.id]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const measure = () => {
      if (!hasBottomMenu()) return onNoMenu(); // turned sideways on a wide phone: the menu is now at the side
      const r = document.querySelector(`[data-tour="${step.id}"]`)?.getBoundingClientRect();
      if (r) setBox({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    measure();
    // The button can move when the phone is turned or when the page or its font finishes loading.
    const watch = new ResizeObserver(measure);
    watch.observe(document.body);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure);
    document.fonts?.ready.then(measure);
    return () => { watch.disconnect(); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure); };
  }, [step.id]);

  // The card sits above the lit button. On a phone held sideways there is no room above Add, so it goes beside it.
  // The dashboard and the set-up button are on the page itself, so for those the card is at the bottom of the screen.
  const beside = step.id === "add" && window.innerHeight <= 420;
  const floor = box && (onPage ? window.innerHeight - 14 : beside ? box.top + box.height : box.top - 18);
  const next = () => { if (!last) return setN(n + 1); start.current = setup; ref.current.close(); };
  return (
    <dialog ref={ref} className="sx-tour" aria-labelledby="sx-tour-title" onClose={() => onClose(start.current)}>
      {box && <div className={`sx-tour-ring ${step.id === "add" ? "round" : ""}`} style={box} onClick={next} />}
      {box && !onPage && <div className="sx-tour-tip" style={{ left: box.left + box.width / 2, top: box.top - 26 }} />}
      {box && <div ref={card} tabIndex={-1} className={`sx-tour-card ${onPage ? "right" : ""}`} style={{ bottom: window.innerHeight - floor, maxHeight: floor - (setup && box.top + box.height < floor - 230 ? box.top + box.height + 12 : 8) }}>
        <div className="row"><p className="dim">{n + 1} of {steps.length}</p>{(!last || setup) && <button className="skip" onClick={() => ref.current.close()}>{setup ? "Later" : "Skip"}</button>}</div>
        <div aria-live="polite">
          <h2 id="sx-tour-title">{step.title}</h2>
          <p>{step.text}</p>
        </div>
        <div className="acts">
          {n > 0 && <button onClick={() => setN(n - 1)}>Back</button>}
          <button className="main" onClick={next}>{setup ? "Start" : last ? "Done" : "Next"}</button>
        </div>
      </div>}
    </dialog>
  );
}
