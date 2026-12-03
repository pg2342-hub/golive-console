import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Data } from "./data";
import { compare, type Release, type Rules } from "./release";

// ---------- small persisted state (per browser; this demo has no accounts) ----------

function readStore<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private window or storage blocked: the app still works, it just forgets */
  }
}

export type Theme = "system" | "light" | "dark";
export type Review = { verdict: "acceptable" | "problem"; note: string; at: string };

interface Ctx {
  data: Data;
  saved: Rules;
  rules: Rules;
  setRules: (r: Rules) => void;
  isDraft: boolean;
  resetRules: () => void;
  release: (key: string, rules?: Rules) => Release;
  reviews: Record<string, Review>;
  setReview: (id: string, r: Review | null) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside the provider");
  return c;
}

export function AppProvider({ data, children }: { data: Data; children: ReactNode }) {
  const saved: Rules = useMemo(
    () => ({ requireGate: true, protect: data.release.protect, maxRegressions: data.release.maxRegressions, maxCostIncrease: data.release.maxCostIncrease }),
    [data],
  );
  const [rules, setRulesState] = useState<Rules>(() => readStore("golive.rules", saved));
  const [reviews, setReviews] = useState<Record<string, Review>>(() => readStore("golive.reviews", {}));
  const [theme, setThemeState] = useState<Theme>(() => readStore("golive.theme", "system"));

  useEffect(() => {
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const value: Ctx = {
    data,
    saved,
    rules,
    setRules: (r) => {
      setRulesState(r);
      writeStore("golive.rules", r);
    },
    isDraft: JSON.stringify(rules) !== JSON.stringify(saved),
    resetRules: () => {
      setRulesState(saved);
      writeStore("golive.rules", saved);
    },
    release: (key, r = rules) => compare(data.agents[data.production], data.agents[key], data.cases, data.runs, r),
    reviews,
    setReview: (id, r) => {
      const next = { ...reviews };
      if (r) next[id] = r;
      else delete next[id];
      setReviews(next);
      writeStore("golive.reviews", next);
    },
    theme,
    setTheme: (t) => {
      setThemeState(t);
      writeStore("golive.theme", t);
    },
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

// ---------- hash routing: #/release/candidate, #/conversations/candidate/conv-0060 ----------

export function useRoute(): string[] {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
}

export const href = (...parts: string[]) => "#/" + parts.map(encodeURIComponent).join("/");

export function go(...parts: string[]) {
  window.location.hash = href(...parts);
}
