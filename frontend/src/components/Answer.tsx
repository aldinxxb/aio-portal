import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Chain, Ref } from "../api";
import { ChainDetails, FitList } from "./ChainCard";
import { alternatives, does } from "../plain";
import { useExpert } from "../view";
import { PROBLEMS, WHERE } from "../valley/places";
import Thumb from "./Thumb";
import OpenData, { type Source } from "./OpenData";
import type { ValleyView } from "./Valley";

// The answer first: one workflow, why it suits the study in three lines, and one thing to do
// next. A simpler and a more detailed workflow stand below; everything else is on request.

const name = (item: Ref) => item.label ?? item.id;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// At most three good reasons, and the one thing worth knowing before choosing it.
function reasons(c: Chain, outputs: string[]): { good: string[]; watch: string | null } {
  const good: string[] = [];
  if (outputs.length) good.push(`Gives ${outputs.length === 1 ? `the ${outputs[0]}` : outputs.join(", ")} you asked for`);
  const price = c.all_open ? "open-source software" : c.all_free ? "free software" : null;
  if (c.kind === "reference") good.push(price ? `Standard practice, with ${price}` : "Standard practice");
  else if (price) good.push(`Runs with ${price}`);
  const missing = c.inputs.filter((i) => i.state === "missing");
  const unmet = (c.study_fit?.rules ?? []).find((r) => r.status === "fail");
  return {
    good,
    watch: c.reasons[0]
      ?? (missing.length ? `No open data for ${missing.map(name).join(", ")}` : null)
      ?? (!c.all_free ? `Needs a licence for ${c.software.filter((s) => !s.free && !s.open).map(name).join(" and ")}` : null)
      ?? (unmet ? `Less suited on one point: ${unmet.label ?? unmet.id} (${unmet.detail})` : null),
  };
}

export default function Answer({ chains, best, outputs, output, challenge, onAdjust, onView, sources, beside }: {
  chains: Chain[];
  best: Chain | null;              // the portal's choice (null: nothing can run yet)
  outputs: string[];               // the expected outputs, as the user reads them
  output?: string | null;          // the first of them (its id), to draw what it looks like
  challenge?: string | null;
  onAdjust: (chain: Chain) => void;
  onView?: (view: ValleyView) => void;   // the valley behind the page, when there is one
  sources?: Source[];              // the open data to choose from (those covering the study area); else all known
  beside?: ReactNode;              // shown next to the simpler and more detailed workflows
}) {
  const [other, setOther] = useState<string | null>(null);          // another workflow the user is looking at
  const [open, setOpen] = useState<"how" | "why" | null>(null);
  const first = best ?? chains[0] ?? null;
  const shown = chains.find((c) => c.id === other) ?? first;
  const expert = useExpert();
  const [hot, setHot] = useState<number | null>(null);              // the step under the pointer
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!onView || !shown) return;
    const scene = PROBLEMS.find((p) => p.id === challenge), taken: string[] = [];
    onView({
      scene: scene?.id ?? null, see: scene?.see ?? {}, focus: null, zoom: 1,
      marks: shown.steps.map((s, i) => {
        const role = s.roles.find((r) => WHERE[r.id])?.id ?? "Role_ChannelRouting", place = JSON.stringify(WHERE[role]);
        taken.push(place);
        return { id: s.method.id, spot: WHERE[role], label: does(s.roles), number: i + 1, on: hot === i,
                 shift: (taken.filter((t) => t === place).length - 1) * 42, onHover: (on: boolean) => setHot(on ? i : null) };
      }),
    });
  }, [onView, shown, challenge, hot]);
  const unfold = (what: "how" | "why") => {
    setOpen(open === what ? null : what);
    if (open !== what && onView) requestAnimationFrame(() => requestAnimationFrame(() => more.current?.scrollIntoView({ behavior: "smooth", block: "start" })));
  };
  if (!shown || !first) return null;
  const { good, watch } = reasons(shown, outputs);
  const { simpler, detailed } = alternatives(first, chains);
  const look = (id: string | null) => { setOther(id); setOpen(null); };
  const offers = [
    { chain: simpler, kicker: "Simpler" },
    { chain: detailed, kicker: "More detailed" },
  ].filter((o): o is { chain: Chain; kicker: string } => !!o.chain);

  return (
    <>
    <section className={`answer${onView ? " on-stage" : ""}`}>
      <p className="answer-kicker">
        {shown.id !== first.id ? "Another option" : best ? "Recommended for you" : "Closest match, not ready yet"}
        {shown.id !== first.id && <button className="link-btn" onClick={() => look(null)}>Back to the recommendation</button>}
      </p>
      <h1>{shown.label?.split(" ").map((word, i) => <span key={i}>{word} </span>)}</h1>
      {output && (
        <figure className="answer-get"><Thumb output={output} /><figcaption>What you get<strong>{outputs.join(", ").replace(/^./, (x) => x.toUpperCase())}</strong></figcaption></figure>
      )}
      <ol className="answer-steps">
        {shown.steps.map((s, i) => (
          <li key={s.method.id} className={hot === i ? "on" : ""} onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)}>
            <b>{i + 1}</b><span>{expert ? name(s.method) : does(s.roles)}</span>
          </li>
        ))}
      </ol>
      <OpenData chain={shown} sources={sources} />
      <ul className="answer-why">
        {good.map((g) => <li key={g} className="yes">{g}</li>)}
        {watch && <li className="watch">{watch}</li>}
      </ul>
      <div className="answer-actions">
        <button className="btn btn-primary" aria-expanded={open === "how"} onClick={() => unfold("how")}>
          {open === "how" ? "Hide the steps and data" : "See how to set it up"}
        </button>
        {(shown.study_fit?.rules.length ?? 0) > 0 && (
          <button className="link-btn" aria-expanded={open === "why"} onClick={() => unfold("why")}>
            {open === "why" ? "Hide the reasons" : "Why this one?"}
          </button>
        )}
      </div>
    </section>
    <div ref={more} className="answer-more">
      {open === "why" && <div className="answer-open"><FitList chain={shown} /></div>}
      {open === "how" && <div className="answer-open"><ChainDetails chain={shown} onAdjust={onAdjust} withFit={false} /></div>}

      {(offers.length > 0 || beside) && (
        <div className="answer-others">
          {offers.map(({ chain, kicker }) => (
            <button key={kicker} className={shown.id === chain.id ? "on" : ""} aria-pressed={shown.id === chain.id}
                    onClick={() => look(shown.id === chain.id ? null : chain.id)}>
              <span>{kicker} · {plural(chain.inputs.length, "input")}</span>
              <strong>{chain.label}</strong>
            </button>
          ))}
          {beside}
        </div>
      )}
    </div>
    </>
  );
}
