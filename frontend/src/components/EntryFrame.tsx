import type { ReactNode } from "react";

// The frame shared by the entries: the pages of a flow, and a bar fixed at the bottom of the
// screen to move between them. Every entry reads and moves the same way: one page at a time.

// the title of a page that is not a question (the ontology)
export function PageTitle({ title, lead, aside }: { title: string; lead?: string; aside?: ReactNode }) {
  return (
    <div className="ptitle">
      <h1>{title}</h1>
      {lead && <p>{lead}</p>}
      {aside && <span className="ptitle-aside">{aside}</span>}
    </div>
  );
}

export type PageStep = { title: string; sub?: string };

export function PageSteps({ steps, current, reachable, onGo }: {
  steps: PageStep[];
  current: number;
  reachable: (index: number) => boolean;   // a page can be opened once the ones before are filled in
  onGo: (index: number) => void;
}) {
  return (
    <ol className="psteps" aria-label={`Step ${current + 1} of ${steps.length}`}>
      {steps.map((step, i) => (
        <li key={step.title}>
          <button className={i === current ? "on" : i < current ? "done" : ""} title={step.sub}
                  disabled={!reachable(i)} aria-current={i === current ? "step" : undefined} onClick={() => onGo(i)}>
            <i aria-hidden="true" />{step.title}
          </button>
        </li>
      ))}
    </ol>
  );
}

// The bar at the bottom of a page, fixed to the bottom of the screen while the page is in view:
// Back on the left, the study so far in the middle, Next on the right (with why it is not
// possible yet, when it is not).
export function PageNav({ onBack, onNext, nextLabel = "Next", nextDisabled, note, summary, quiet = false }: {
  onBack?: () => void; onNext?: () => void; nextLabel?: string; nextDisabled?: boolean;
  note?: ReactNode;      // a word next to Next (why it is not possible yet, or what it will do)
  summary?: ReactNode;   // the study so far, in one line
  quiet?: boolean;       // Next is a secondary action (e.g. "Start again")
}) {
  return (
    <div className="pnav">
      {onBack ? <button className="btn" onClick={onBack}>Back</button> : <span className="pnav-gap" />}
      <span className="pnav-summary">{summary}</span>
      {note && <span className="muted pnav-note">{note}</span>}
      {onNext && <button className={`btn${quiet ? "" : " btn-primary"}`} disabled={nextDisabled} onClick={onNext}>{nextLabel}</button>}
    </div>
  );
}
