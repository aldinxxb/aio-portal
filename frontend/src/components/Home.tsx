import { useEffect, useState } from "react";
import { getOptions, type Option } from "../api";
import { CARDS } from "../entries";
import type { Go } from "../searchIndex";
import { ago, loadDraft } from "../share";
import { PROBLEMS } from "../valley/places";
import type { Entry } from "./EntryCards";
import SearchBar from "./SearchBar";
import Thumb from "./Thumb";
import type { ValleyView } from "./Valley";

// The start page: a water problem is chosen where it happens, in the valley; then a question in
// plain words leads to the results.

const ICONS: Record<string, string> = {
  ClimateChange: "M10 4a2 2 0 0 1 4 0v9.500a4 4 0 1 1-4 0ZM12 9v8",
  Drought: "M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600 19 19M19 5l-1.400 1.400M6.400 17.600 5 19",
  LandUseChange: "M4 20V10l8-6 8 6v10ZM10 20v-6h4v6",
  Flood: "M3 10c2.500-3 4.500-3 7 0s4.500 3 7 0 3-2 4-1M3 17c2.500-3 4.500-3 7 0s4.500 3 7 0 3-2 4-1",
  WaterQuality: "M12 3s6.500 7 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10 12 3 12 3ZM9 15h.1M13 17h.1M14 13h.1",
  WaterAvailabilty: "M6 21V9h12v12M4 9l8-6 8 6M12 9v7M9.500 16h5v3h-5Z",
};
const Icon = ({ id }: { id: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[id]} /></svg>
);

export default function Home({ onStart, onGo, onResume, onView }: {
  onStart: (entry: Entry) => void; onGo: (go: Go) => void; onResume: (entry: Entry, state: unknown) => void;
  onView: (view: ValleyView) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [asks, setAsks] = useState<Option[] | null>(null);
  const problem = PROBLEMS.find((p) => p.id === picked) ?? null;

  useEffect(() => {
    const shown = PROBLEMS.find((p) => p.id === (picked ?? over));
    onView({
      scene: shown?.id ?? null, see: shown?.see ?? {}, focus: picked ? shown!.spot : null, zoom: picked ? .95 : 1,
      marks: picked ? [] : PROBLEMS.map((p) => ({
        id: p.id, spot: p.spot, label: p.name, line: p.line, icon: <Icon id={p.id} />,
        onPick: () => { setOver(null); setPicked(p.id); },
        onHover: (on) => setOver((now) => (on ? p.id : now === p.id ? null : now)),
      })),
    });
  }, [picked, over, onView]);

  useEffect(() => {
    if (!picked) return;
    let gone = false;
    setAsks(null);
    getOptions("output", { challenge: picked })
      .then((found) => { if (!gone) setAsks(found.filter((o) => o.enabled).sort((a, b) => Number(b.suggested) - Number(a.suggested))); })
      .catch(() => { if (!gone) setAsks([]); });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPicked(null); };
    window.addEventListener("keydown", onKey);
    return () => { gone = true; window.removeEventListener("keydown", onKey); };
  }, [picked]);

  if (problem) {
    return (
      <div className="home asking" key={problem.id}>
        <button className="home-back" onClick={() => setPicked(null)}>The valley</button>
        <h1><span className="home-badge"><Icon id={problem.id} /></span>{problem.name}</h1>
        <p className="home-lead">What do you want to know?</p>
        <div className="asks">
          {asks === null && <p className="muted">Looking up the questions…</p>}
          {asks?.length === 0 && <p className="muted">The questions could not be loaded. Try again in a moment.</p>}
          {asks?.slice(0, 6).map((o) => (
            <button key={o.id} onClick={() => onGo({
              kind: "results",
              state: { answers: { challenge: problem.id, outputs: [o.id] }, labels: { [problem.id]: problem.name, [o.id]: o.label ?? o.id } },
            })}>
              <Thumb output={o.id} />
              <span>{o.hint ?? o.label}<small>{o.label && o.label[0].toUpperCase() + o.label.slice(1)}</small></span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const starts = CARDS.filter((c) => c.id === "data" || c.id === "software");
  // the latest unfinished study, whichever way it was started
  const last = (["challenge", "data", "software"] as Entry[]).map((entry) => ({ entry, draft: loadDraft(entry) })).filter((d) => d.draft)
    .sort((a, b) => b.draft!.saved - a.draft!.saved)[0];
  return (
    <div className="home">
      <h1>Where is your water problem?</h1>
      <p className="home-lead">Choose it, and get the model that answers it with the open data to run it.</p>
      <SearchBar onGo={onGo} big />
      <div className="home-list">{PROBLEMS.map((p) => <button key={p.id} onClick={() => setPicked(p.id)}><Icon id={p.id} />{p.name}</button>)}</div>
      <p className="home-or">Or start from what you have</p>
      <div className="home-starts">
        {starts.map((card) => (
          <button key={card.id} className={`home-start is-${card.id}`} onClick={() => onStart(card.id)}>
            <span className="home-icon">{card.icon}</span>
            <span><strong>{card.title}</strong><span>{card.text}</span></span>
          </button>
        ))}
      </div>
      {last?.draft && (
        <p className="home-resume">
          Your last study, {ago(last.draft.saved)}: {last.draft.summary}.{" "}
          <button className="link-btn" onClick={() => onResume(last.entry, last.draft!.state)}>Continue</button>
        </p>
      )}
    </div>
  );
}
