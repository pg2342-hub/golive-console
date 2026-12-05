import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AppProvider, useApp, useRoute, type Project } from "./app";
import { Toasts, Working } from "./ui";
import { importProject, loadFiles, saveFiles } from "./importer";
import { loadData, type Data } from "./data";
import { Compare, Conversations, DataPage, NotFound, ProjectPage, ReleaseDetail, Releases, RulesPage } from "./pages";
import { Tour, useTour } from "./tour";
import { Nav } from "./ui";
import "./styles.css";

function Screen() {
  const [page, a, b] = useRoute();
  const tour = useTour();
  const { project } = useApp();
  const startTour = () => {
    if (project.which === "sample") return tour.setStep(0);
    try { sessionStorage.setItem("golive.tourNow", "1"); } catch { /* fine */ }
    project.use("sample"); // the sample remounts, and its tour starts from the note above
  };
  let here = "releases";
  let body;
  if (!page) body = <Releases />;
  else if (page === "release" && a) body = <ReleaseDetail key={a} k={a} />;
  else if (page === "conversations" && a && b) { here = "conversations"; body = <Compare key={a + b} k={a} id={b} />; }
  else if (page === "conversations") { here = "conversations"; body = <Conversations key={a ?? ""} initialCand={a} />; }
  else if (page === "reviews") { here = "reviews"; body = <Conversations key="reviews" reviewsOnly />; }
  else if (page === "rules") { here = "rules"; body = <RulesPage />; }
  else if (page === "data") { here = "data"; body = <DataPage />; }
  else if (page === "project") { here = "project"; body = <ProjectPage onTour={startTour} />; }
  else body = <NotFound />;
  return (
    <div className="app">
      <Nav here={here} onTour={startTour} />
      <main className="main" id="main">{body}</main>
      <Tour step={tour.step} setStep={tour.setStep} />
    </div>
  );
}

function Root() {
  const [sample, setSample] = useState<Data | null>(null);
  const [yours, setYours] = useState<Data | null>(null);
  const [which, setWhich] = useState<"sample" | "yours">(() => {
    try { return localStorage.getItem("golive.which") === "yours" ? "yours" : "sample"; } catch { return "sample"; }
  });
  const [error, setError] = useState("");
  useEffect(() => {
    loadData().then(setSample).catch((e: Error) => setError(e.message));
    loadFiles().then((files) => {
      if (!files) return;
      try { setYours(importProject(files)); } catch { saveFiles(null); }
    });
  }, []);
  const use = (w: "sample" | "yours") => {
    setWhich(w);
    try { localStorage.setItem("golive.which", w); } catch { /* fine */ }
  };
  const project: Project = {
    has: !!yours,
    name: yours?.project ?? "",
    which: which === "yours" && yours ? "yours" : "sample",
    use,
    open: async (files, phase, pause) => {
      phase?.(`Checking ${files.length} file${files.length === 1 ? "" : "s"}`);
      const [d] = await Promise.all([
        new Promise<ReturnType<typeof importProject>>((res, rej) => setTimeout(() => { try { res(importProject(files)); } catch (e) { rej(e); } }, 0)), // throws a readable error
        pause?.(),
      ]);
      phase?.("Saving it in this browser");
      await Promise.all([saveFiles(files), pause?.()]);
      phase?.("Opened " + d.project); // the page shows its check before the app switches to this project
      if (phase) await new Promise((r) => setTimeout(r, 800));
      setYours(d);
      use("yours");
    },
    forget: () => {
      setYours(null);
      use("sample");
      saveFiles(null);
      try { localStorage.removeItem("golive.rules.yours"); localStorage.removeItem("golive.reviews.yours"); } catch { /* fine */ }
    },
  };
  if (error) return <p style={{ padding: 24 }}>The demo data did not load ({error}). Reload to try again.</p>;
  if (!sample) return <div style={{ padding: 24 }}><Working label="Loading the recorded releases" /></div>;
  const data = project.which === "yours" && yours ? yours : sample;
  return (
    <>
      <AppProvider key={data.source + data.project} data={data} project={project}>
        <Screen />
      </AppProvider>
      <Toasts />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
