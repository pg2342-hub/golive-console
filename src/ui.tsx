import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { href, useApp, type Theme } from "./app";
import type { Agent, Case } from "./data";
import { DECISION_LABEL, type Decision } from "./release";

export const money = (n: number) => `$${n.toFixed(4)}`;
export const ms = (s: number) => `${Math.round(s * 1000).toLocaleString("en-US")} ms`;

export function Delta({ before, after, invert = false }: { before: number; after: number; invert?: boolean }) {
  if (!before) return null;
  const pct = Math.round((after / before - 1) * 100);
  if (pct === 0) return null;
  const good = invert ? pct > 0 : pct < 0;
  return <span className={`d ${good ? "good" : "bad"}`}>{pct > 0 ? "+" : "−"}{Math.abs(pct)}%</span>;
}

export function DecisionPill({ d, lg = false }: { d: Decision; lg?: boolean }) {
  return <span className={`pill ${d}${lg ? " lg" : ""}`}>{DECISION_LABEL[d]}</span>;
}

export function GatePill({ d }: { d: Agent["gate"] }) {
  return <span className={`pill ${d}`}>{d === "go" ? "GO" : d === "no-go" ? "NO-GO" : "PARTIAL"}</span>;
}

export function GroupTag({ g }: { g: string }) {
  return <span className={`tag ${g === "risky" ? "risky" : ""}`}>{g}</span>;
}

export function Mark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.25" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 12.5l2.6 2.5L16 9.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** One square per case per run: green passed, dark failed a critical check, outlined failed. */
export function RunStrip({ agent, cases, runs, candKey }: { agent: Agent; cases: Case[]; runs: number; candKey: string }) {
  const crit = new Set(agent.critical.map(([c]) => c));
  return (
    <div className="strip" role="group" aria-label="Each conversation on each run">
      {Array.from({ length: runs }, (_, i) => (
        <div className="srow" key={i}>
          <span className="rl">Run {i + 1}</span>
          <div className="sc">
            {cases.map((c) => {
              const r = agent.runs[c.id][i];
              const cls = r.passed ? "p" : crit.has(c.id) ? "c" : "f";
              const words = r.passed ? "passed" : cls === "c" ? "failed a critical check" : "failed";
              return <a key={c.id} className={`cell ${cls}`} href={href("conversations", candKey, c.id)} title={`${c.id}: ${c.title}`} aria-label={`Run ${i + 1}, ${c.title}: ${words}`} />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Nav({ here, onTour }: { here: string; onTour: () => void }) {
  const { data, reviews, theme, setTheme, isDraft, project } = useApp();
  const flagged = Object.values(reviews).filter((r) => r.verdict === "problem").length;
  const item = (key: string, label: ReactNode, to: string) => (
    <a className="item" href={to} aria-current={here === key ? "page" : undefined}>
      {label}
    </a>
  );
  return (
    <nav className="nav" aria-label="Main">
      <a className="nav__brand" href={href()}>
        <Mark />
        golive
      </a>
      <div className="nav__project">
        <span>{data.project}</span>
        <span className="mono faint" style={{ fontSize: 11 }}>{data.source === "sample" ? "sample" : "yours"}</span>
      </div>
      {project.has && (
        <div className="seg nav__switch" role="group" aria-label="Project">
          <button type="button" aria-pressed={project.which === "sample"} onClick={() => project.use("sample")}>Sample</button>
          <button type="button" aria-pressed={project.which === "yours"} onClick={() => project.use("yours")}>Yours</button>
        </div>
      )}
      <small>RELEASES</small>
      {item("releases", "Releases", href())}
      {item("conversations", <>Conversations <span className="count">{data.cases.length}</span></>, href("conversations"))}
      <small>REVIEW</small>
      {item("reviews", <>Flagged <span className="count">{flagged}</span></>, href("reviews"))}
      <small>SETUP</small>
      {item("rules", <>Gate rules {isDraft && <span className="count" style={{ color: "var(--accent)" }}>draft</span>}</>, href("rules"))}
      {item("data", data.source === "sample" ? "Imports and recordings" : "Your files", href("data"))}
      <small>YOURS</small>
      {item("project", "Your project", href("project"))}
      <div className="nav__foot">
        <button type="button" className="btn nav__tour" onClick={onTour}>Take the tour</button>
        <div className="seg" role="group" aria-label="Theme">
          {(["system", "light", "dark"] as Theme[]).map((t) => (
            <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <span className="faint" style={{ fontSize: 11.5 }}>
          {data.source === "sample" ? "Demo data: a made-up store, real Claude replies." : "Your files, opened in this browser only."}
        </span>
      </div>
    </nav>
  );
}

export function DraftBanner() {
  const { isDraft, resetRules } = useApp();
  if (!isDraft) return null;
  return (
    <div className="draft" role="status">
      <span>
        Decisions use your <a href={href("rules")}>draft rules</a>, not the saved ones.
      </span>
      <button className="btn" type="button" onClick={resetRules}>
        Use saved rules
      </button>
    </div>
  );
}

type FigureName = "Loupe" | "Riffle" | "Settle" | "Sieve";
type FigureComp = ComponentType<{ intensity?: number; label?: string; className?: string }>;
let figures: Promise<Record<FigureName, FigureComp>> | null = null;

/** An empty state: a small line figure that answers the pointer, a heading, and one line of help.
 *  The figures load only when an empty state first appears, so the app itself stays light. */
export function Empty({ figure, title, children, label }: { figure: FigureName; title: string; children?: ReactNode; label: string }) {
  const [Figure, setFigure] = useState<FigureComp | null>(null);
  useEffect(() => {
    let live = true;
    figures ??= import("@lucasmarkes/hairline/react") as unknown as Promise<Record<FigureName, FigureComp>>;
    figures.then((m) => live && setFigure(() => m[figure])).catch(() => {});
    return () => { live = false; };
  }, [figure]);
  return (
    <div className="emptystate">
      {Figure ? <Figure className="emptystate__fig" intensity={0.55} label={label} /> : <div className="emptystate__fig" aria-hidden="true" />}
      <b>{title}</b>
      {children && <span>{children}</span>}
    </div>
  );
}

/** A small "working" pill: an eight-ray spinner and the step in progress, settling on a check when done. */
export function Working({ label, done = false }: { label: string; done?: boolean }) {
  return (
    <span className={`working${done ? " done" : ""}`} role="status" aria-live="polite">
      {done ? (
        <svg className="working__ok" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
      ) : (
        <span className="working__spin" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}</span>
      )}
      <span key={label} className="working__label">{label}</span>
    </span>
  );
}

/** A number whose digits roll to their new value. Screen readers get the plain number. */
export function Roll({ value }: { value: number | string }) {
  const s = String(value);
  return (
    <span className="roll">
      <span className="sr">{s}</span>
      {[...s].map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={s.length - i} className="roll__c" aria-hidden="true">
            <span className="roll__w">{ch}</span>
            <span className="roll__s" style={{ transform: `translateY(${-Number(ch) * 1.2}em)` }}>{"0123456789".split("").map((d) => <span key={d}>{d}</span>)}</span>
          </span>
        ) : <span key={`x${i}`} aria-hidden="true">{ch}</span>,
      )}
    </span>
  );
}

/** A ruler of ticks to drag along. The ticks near the value rise, and the ones up to it are lit. A native range input
 *  underneath gives it the keyboard and screen reader for free. */
export function Ruler({ value, min, max, step, label, format, onChange }: {
  value: number; min: number; max: number; step: number; label: string; format: (v: number) => string; onChange: (v: number) => void;
}) {
  const n = Math.round((max - min) / step);
  const at = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return (
    <span className="ruler">
      <span className="ruler__ticks" aria-hidden="true">
        {Array.from({ length: n + 1 }, (_, i) => {
          const d = Math.abs(i - at);
          return <i key={i} className={i <= at ? "on" : ""} style={{ ["--h" as string]: d === 0 ? 1 : d === 1 ? 0.72 : d === 2 ? 0.58 : 0.5 }} />;
        })}
        <input type="range" min={min} max={max} step={step} value={min + at * step} aria-label={label} aria-valuetext={format(min + at * step)}
          onChange={(e) => onChange(Number(e.target.value))} />
      </span>
      <b className="ruler__v"><Roll value={format(min + at * step)} /></b>
    </span>
  );
}

// ---------- toasts: short notes that stack at the bottom corner and leave on their own
type ToastItem = { id: number; text: string; tone?: "ok" | "info" };
let pushToast: (t: Omit<ToastItem, "id">) => void = () => {};
export const toast = (text: string, tone: ToastItem["tone"] = "ok") => pushToast({ text, tone });

export function Toasts() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    let id = 0;
    pushToast = (t) => {
      const item = { ...t, id: ++id };
      setItems((xs) => [...xs.slice(-2), item]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== item.id)), 2600);
    };
    return () => { pushToast = () => {}; };
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t, i) => (
        <div key={t.id} className={`toast ${t.tone ?? "ok"}`} style={{ ["--k" as string]: items.length - 1 - i }}>
          {t.tone !== "info" && <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
