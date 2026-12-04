import type { Entry } from "./EntryCards";
import SearchBar from "./SearchBar";
import { CARDS } from "../entries";
import { challengeGo, setupGo, type Go } from "../searchIndex";
import { ago, loadDraft } from "../share";

// The start page: one question, one search box, three situations.

const flood = { id: "Flood", label: "flood" };
const drought = { id: "Drought", label: "drought" };
const EXAMPLES: { text: string; go: Go }[] = [
  { text: "I need a flood hazard map", go: challengeGo(flood, [{ id: "FloodHazardMap", label: "flood hazard map", question: null, challenge: flood }]) },
  { text: "How low will the river get?", go: challengeGo(drought, [{ id: "LowFlowIndicator", label: "low-flow indicator", question: null, challenge: drought }]) },
  { text: "Does HEC-HMS fit my flood study?", go: setupGo({ software: "HEC-HMS" }, flood) },
];

export default function Home({ onStart, onGo, onResume }: {
  onStart: (entry: Entry) => void; onGo: (go: Go) => void; onResume: (entry: Entry, state: unknown) => void;
}) {
  const starts = CARDS.filter((c) => c.id !== "ontology");
  // the latest unfinished study, whichever way it was started
  const last = starts.map((c) => ({ entry: c.id, draft: loadDraft(c.id) })).filter((d) => d.draft)
    .sort((a, b) => b.draft!.saved - a.draft!.saved)[0];

  return (
    <div className="home">
      <h1>What do you want to know about water?</h1>
      <p className="home-lead">Find the right hydrological model, and the open data to run it.</p>
      <SearchBar onGo={onGo} big />
      <div className="home-examples">
        {EXAMPLES.map((e) => <button key={e.text} onClick={() => onGo(e.go)}>{e.text}</button>)}
      </div>
      <div className="home-starts">
        {starts.map((card) => (
          <button key={card.id} className={`home-start is-${card.id}`} onClick={() => onStart(card.id)}>
            <span className="home-icon">{card.icon}</span>
            <strong>{card.title}</strong>
            <span>{card.text}</span>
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
