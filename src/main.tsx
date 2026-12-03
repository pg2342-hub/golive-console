import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AppProvider, useRoute } from "./app";
import { loadData, type Data } from "./data";
import { Compare, Conversations, DataPage, NotFound, ReleaseDetail, Releases, RulesPage } from "./pages";
import { Nav } from "./ui";
import "./styles.css";

function Screen() {
  const [page, a, b] = useRoute();
  let here = "releases";
  let body;
  if (!page) body = <Releases />;
  else if (page === "release" && a) body = <ReleaseDetail key={a} k={a} />;
  else if (page === "conversations" && a && b) { here = "conversations"; body = <Compare key={a + b} k={a} id={b} />; }
  else if (page === "conversations") { here = "conversations"; body = <Conversations key={a ?? ""} initialCand={a} />; }
  else if (page === "reviews") { here = "reviews"; body = <Conversations key="reviews" reviewsOnly />; }
  else if (page === "rules") { here = "rules"; body = <RulesPage />; }
  else if (page === "data") { here = "data"; body = <DataPage />; }
  else body = <NotFound />;
  return (
    <div className="app">
      <Nav here={here} />
      <main className="main" id="main">{body}</main>
    </div>
  );
}

function Root() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    loadData().then(setData).catch((e: Error) => setError(e.message));
  }, []);
  if (error) return <p style={{ padding: 24 }}>The demo data did not load ({error}). Reload to try again.</p>;
  if (!data) return <p className="muted" style={{ padding: 24 }}>Loading the recorded releases…</p>;
  return (
    <AppProvider data={data}>
      <Screen />
    </AppProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
