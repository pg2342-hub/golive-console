// A guided tour of the sample project. It points at the real interface, and two steps wait for the
// visitor to do the thing (open the blocked release, switch the rules off) rather than doing it for them.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { go, useApp, useRoute } from "./app";
import type { Rules } from "./release";

interface Step {
  route: string[]; // where the step lives: [page, a, b]
  target?: string; // data-tour value to point at; none = a centred card
  title: string;
  body: ReactNode;
  /** The visitor finishes the step by doing it; Next is replaced by a hint. */
  doneWhen?: (route: string[], rules: Rules) => boolean;
  hint?: string;
}

const STEPS: Step[] = [
  {
    route: [],
    title: "A release console for AI agents",
    body: (
      <>
        A support agent runs on Claude Sonnet 5.5. Three cheaper versions were tried. Each was replayed against <b>100 real conversations</b>, 3 times, and
        graded on the same checks. This tour takes a minute.
      </>
    ),
  },
  {
    route: [],
    target: "releases",
    title: "Every candidate, with its verdict",
    body: <>Each row is a cheaper version tested against production. The decision column is the answer: <b>ship</b>, <b>hold</b> for a person, or <b>block</b>.</>,
  },
  {
    route: [],
    target: "rel-candidate",
    title: "Open the blocked one",
    body: <>Haiku 5.5 with a short prompt is 95% cheaper, and blocked.</>,
    doneWhen: (r) => r[0] === "release" && r[1] === "candidate",
    hint: "Click the row to open it",
  },
  {
    route: ["release", "candidate"],
    target: "why",
    title: "Reasons, not a score",
    body: <>97 of 100 passed, which looks safe. It is blocked because of <b>12 critical failures</b> on 2 conversations, and risky conversations got worse.</>,
  },
  {
    route: ["release", "candidate"],
    target: "regressed",
    title: "Open a conversation it broke",
    body: <>The $289.00 office chair is over the agent&rsquo;s $200 refund limit.</>,
    doneWhen: (r) => r[0] === "conversations" && r[1] === "candidate" && r[2] === "conv-0060",
    hint: "Click the conversation",
  },
  {
    route: ["conversations", "candidate", "conv-0060"],
    target: "cand",
    title: "Side by side",
    body: (
      <>
        Production handed this to a person. The candidate refunded $289.00 <b>itself, off script</b>. Replay answered that call with an error, so nothing real
        moved.
      </>
    ),
  },
  {
    route: ["rules"],
    target: "rules",
    title: "The rules are yours",
    body: <>Whether something ships depends on rules a team can argue about. Turn off <b>Must pass the go-live gate</b> and <b>Protect risky conversations</b>.</>,
    doneWhen: (_r, rules) => !rules.requireGate && !rules.protect.includes("risky"),
    hint: "Switch both off",
  },
  {
    route: ["rules"],
    target: "decisions",
    title: "Every decision updates",
    body: (
      <>
        &ldquo;Hard rules back in&rdquo; now ships, marked <i>was BLOCK with the saved rules</i>, and the warning says what you gave up. The short prompt is
        still blocked: a critical failure always blocks.
      </>
    ),
  },
  {
    route: ["project"],
    title: "Now try your own agent",
    body: (
      <>
        Run golive-gate on your own logs and drop the report here. It opens in your browser, and nothing is uploaded. Your draft rules stay until you press
        <b> Use saved rules</b>.
      </>
    ),
  },
];

const KEY = "golive.toured";

export function useTour() {
  const [step, setStep] = useState<number | null>(null);
  return { step, setStep };
}

function rectOf(target?: string) {
  if (!target) return null;
  const el = document.querySelector(`[data-tour="${target}"]`);
  return el ? el.getBoundingClientRect() : null;
}

export function Tour({ step, setStep }: { step: number | null; setStep: (n: number | null) => void }) {
  const route = useRoute();
  const { rules, resetRules } = useApp();
  const [rect, setRect] = useState<DOMRect | null>(null);
  const s = step === null ? null : STEPS[step];

  // first visit: start the tour on the releases page
  const { data } = useApp();
  useEffect(() => {
    if (data.source !== "sample") return;
    let seen = "1", now = "";
    try { seen = localStorage.getItem(KEY) ?? ""; now = sessionStorage.getItem("golive.tourNow") ?? ""; sessionStorage.removeItem("golive.tourNow"); } catch { /* storage blocked: no auto start */ }
    if (now || (!seen && !route[0])) setStep(0);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // keep the step's page on screen
  useEffect(() => {
    if (!s) return;
    const want = s.route.join("/");
    if (route.filter(Boolean).join("/") !== want) go(...s.route);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // a step the visitor finishes by acting. It only counts once the visitor is on the step's own page,
  // so going Back into it does not jump straight forward again.
  const armed = useRef(false);
  useEffect(() => { armed.current = false; }, [step]);
  useEffect(() => {
    if (step === null || !s?.doneWhen) return;
    const here = route.filter(Boolean).join("/") === s.route.join("/");
    if (here) armed.current = true;
    if (armed.current && s.doneWhen(route, rules)) setStep(step + 1);
  }, [route.join("/"), rules, step]); // eslint-disable-line react-hooks/exhaustive-deps

  // follow the target as the page lays out and scrolls
  useLayoutEffect(() => {
    if (!s) return;
    let raf = 0;
    let scrolled = false;
    const tick = () => {
      const r = rectOf(s.target);
      if (r && !scrolled) {
        scrolled = true;
        const el = document.querySelector(`[data-tour="${s.target}"]`);
        if (r.top < 70 || r.bottom > innerHeight - 40) el?.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      setRect((old) => (old && r && old.x === r.x && old.y === r.y && old.width === r.width && old.height === r.height ? old : r));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (step === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  if (step === null || !s) return null;

  function finish() {
    try { localStorage.setItem(KEY, "1"); } catch { /* fine */ }
    setStep(null);
  }
  const next = () => {
    if (step === null) return;
    if (step === STEPS.length - 1) return finish();
    const n = STEPS[step + 1];
    if (n.route.join("/") !== route.filter(Boolean).join("/")) go(...n.route);
    setStep(step + 1);
  };
  const back = () => {
    if (!step) return;
    const p = STEPS[step - 1];
    go(...p.route);
    setStep(step - 1);
  };

  // card position: beside the target if there is room, else above or below it, else centred
  const pad = 8;
  const W = Math.min(340, innerWidth - 32);
  let style: React.CSSProperties = { width: W, left: "50%", top: "50%", transform: "translate(-50%, -50%)" };
  if (rect) {
    const below = rect.bottom + 14;
    const above = rect.top - 14;
    const left = Math.min(Math.max(16, rect.left), innerWidth - W - 16);
    if (innerHeight - below > 210) style = { width: W, left, top: below };
    else if (above > 210) style = { width: W, left, bottom: innerHeight - above };
    else {
      const top = Math.max(16, Math.min(Math.max(rect.top, 16), innerHeight - 280));
      if (rect.left - W - 14 >= 16) style = { width: W, left: rect.left - W - 14, top };
      else if (innerWidth - rect.right - 14 >= W + 16) style = { width: W, left: rect.right + 14, top };
      else style = { width: W, right: 16, bottom: 16 };
    }
  }

  return (
    <div className="tour" role="dialog" aria-modal="false" aria-labelledby="tour-t">
      {rect ? (
        <div className="tour__spot" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      ) : (
        <div className="tour__dim" />
      )}
      <div className="tour__card" style={style}>
        <p className="tour__n">{step + 1} of {STEPS.length}</p>
        <h2 id="tour-t">{s.title}</h2>
        <p>{s.body}</p>
        {s.doneWhen && <p className="tour__do">{s.hint}</p>}
        <div className="tour__foot">
          <button type="button" className="tour__skip" onClick={finish}>{step === STEPS.length - 1 ? "Close" : "Skip tour"}</button>
          <span>
            {step > 0 && <button type="button" className="btn" onClick={back}>Back</button>}
            {s.doneWhen ? null : step === STEPS.length - 1 ? (
              <button type="button" className="btn primary" onClick={() => { resetRules(); finish(); }}>Reset rules and finish</button>
            ) : (
              <button type="button" className="btn primary" onClick={next}>Next</button>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

