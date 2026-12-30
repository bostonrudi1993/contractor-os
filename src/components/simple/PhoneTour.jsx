import { useEffect, useLayoutEffect, useRef, useState } from "react";

// The walkthrough of the bottom menu, shown once on a phone the first time someone signs in.
// It opens each page behind a dark layer, lights up its button and says what the page is for.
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
export function tourSteps({ segment, locked, vans }) {
  const otr = segment === "otr";
  return [
    ["dashboard", "Today", locked(otr ? "loads" : "dispatch") ? "Start here each day. It shows what needs your attention, such as papers about to run out." : `Start here each day. ${TODAY[segment]}`],
    otr ? ["loads", "Loads", "Check a load before you take it, book it, and follow it until the broker pays."]
      : ["people", "People", "Everyone who works for you, with their pay and papers. Tap a name to open it."],
    ["trucks", "Trucks", "Miles, service, papers and costs for each truck. Tap a truck to open it."],
    ["money", "Money", "What came in, what went out and what is left over."],
    ["more", "More", "Everything else is here, such as deadlines, files and settings."],
    ["add", "Add", "Tap this to log fuel, a repair or another cost. It is on every page in this menu."],
  ].filter(([id]) => id === "add" || !locked(id)).map(([id, title, text]) => ({ id, title: vans(title), text: vans(text) }));
}

export default function PhoneTour({ steps, go, onClose, onNoMenu }) {
  const ref = useRef(null), card = useRef(null);
  const [n, setN] = useState(0);
  const [box, setBox] = useState(null); // where the lit button is on screen
  const step = steps[n], last = n === steps.length - 1;

  useEffect(() => { if (!ref.current.open) ref.current.showModal(); card.current?.focus(); }, []);
  // The Add step goes back to Today, so that is where the tour ends.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { go(step.id === "add" ? "dashboard" : step.id); }, [step.id]);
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
    document.fonts?.ready.then(measure);
    return () => { watch.disconnect(); window.removeEventListener("resize", measure); };
  }, [step.id]);

  // The card sits above the lit button. On a phone held sideways there is no room above Add, so it goes beside it.
  const beside = step.id === "add" && window.innerHeight <= 420;
  const floor = box && (beside ? box.top + box.height : box.top - 18);
  const next = () => (last ? ref.current.close() : setN(n + 1));
  return (
    <dialog ref={ref} className="sx-tour" aria-labelledby="sx-tour-title" onClose={onClose}>
      {box && <div className={`sx-tour-ring ${step.id === "add" ? "round" : ""}`} style={box} onClick={next} />}
      {box && <div className="sx-tour-tip" style={{ left: box.left + box.width / 2, top: box.top - 26 }} />}
      {box && <div ref={card} tabIndex={-1} className="sx-tour-card" style={{ bottom: window.innerHeight - floor, maxHeight: floor - 8 }}>
        <div className="row"><p className="dim">{n + 1} of {steps.length}</p>{!last && <button className="skip" onClick={() => ref.current.close()}>Skip</button>}</div>
        <div aria-live="polite">
          <h2 id="sx-tour-title">{step.title}</h2>
          <p>{step.text}</p>
        </div>
        <div className="acts">
          {n > 0 && <button onClick={() => setN(n - 1)}>Back</button>}
          <button className="main" onClick={next}>{last ? "Done" : "Next"}</button>
        </div>
      </div>}
    </dialog>
  );
}
