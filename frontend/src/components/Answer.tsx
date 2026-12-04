import { useState } from "react";
import type { Chain, Ref } from "../api";
import { ChainDetails, FitList } from "./ChainCard";
import { alternatives } from "../plain";
import { count } from "../workflowRank";

// The answer first: one workflow, why it suits the study in three lines, and one thing to do
// next. A simpler and a more detailed workflow stand below; everything else is on request.

const name = (item: Ref) => item.label ?? item.id;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// At most three good reasons, and the one thing worth knowing before choosing it.
function reasons(c: Chain, outputs: string[]): { good: string[]; get: string | null; watch: string | null } {
  const good: string[] = [];
  if (outputs.length) good.push(`Gives ${outputs.length === 1 ? `the ${outputs[0]}` : outputs.join(", ")} you asked for`);
  const price = c.all_open ? "open-source software" : c.all_free ? "free software" : null;
  if (c.kind === "reference") good.push(price ? `Standard practice, with ${price}` : "Standard practice");
  else if (price) good.push(`Runs with ${price}`);
  const open = count(c, "open_data");
  const missing = c.inputs.filter((i) => i.state === "missing");
  const unmet = (c.study_fit?.rules ?? []).find((r) => r.status === "fail");
  return {
    good,
    get: open ? `${plural(open, "input")} to get, all available as open data` : missing.length ? null : "You already have all the data",
    watch: c.reasons[0]
      ?? (missing.length ? `No open data for ${missing.map(name).join(", ")}` : null)
      ?? (!c.all_free ? `Needs a licence for ${c.software.filter((s) => !s.free && !s.open).map(name).join(" and ")}` : null)
      ?? (unmet ? `Less suited on one point: ${unmet.label ?? unmet.id} (${unmet.detail})` : null),
  };
}

export default function Answer({ chains, best, outputs, onAdjust }: {
  chains: Chain[];
  best: Chain | null;              // the portal's choice (null: nothing can run yet)
  outputs: string[];               // the expected outputs, as the user reads them
  onAdjust: (chain: Chain) => void;
}) {
  const [other, setOther] = useState<string | null>(null);          // another workflow the user is looking at
  const [open, setOpen] = useState<"how" | "why" | null>(null);
  const first = best ?? chains[0] ?? null;
  const shown = chains.find((c) => c.id === other) ?? first;
  if (!shown || !first) return null;
  const { good, get, watch } = reasons(shown, outputs);
  const { simpler, detailed } = alternatives(first, chains);
  const look = (id: string | null) => { setOther(id); setOpen(null); };
  const offers = [
    { chain: simpler, kicker: "Simpler" },
    { chain: detailed, kicker: "More detailed" },
  ].filter((o): o is { chain: Chain; kicker: string } => !!o.chain);

  return (
    <section className="answer">
      <p className="answer-kicker">
        {shown.id !== first.id ? "Another option" : best ? "Recommended for you" : "Closest match, not ready yet"}
        {shown.id !== first.id && <button className="link-btn" onClick={() => look(null)}>Back to the recommendation</button>}
      </p>
      <h1>{shown.label}</h1>
      <ul className="answer-why">
        {good.map((g) => <li key={g} className="yes">{g}</li>)}
        {get && <li className={get.startsWith("You") ? "yes" : "get"}>{get}</li>}
        {watch && <li className="watch">{watch}</li>}
      </ul>
      <div className="answer-actions">
        <button className="btn btn-primary" aria-expanded={open === "how"} onClick={() => setOpen(open === "how" ? null : "how")}>
          {open === "how" ? "Hide the steps and data" : "See how to set it up"}
        </button>
        {(shown.study_fit?.rules.length ?? 0) > 0 && (
          <button className="link-btn" aria-expanded={open === "why"} onClick={() => setOpen(open === "why" ? null : "why")}>
            {open === "why" ? "Hide the reasons" : "Why this one?"}
          </button>
        )}
      </div>
      {open === "why" && <div className="answer-open"><FitList chain={shown} /></div>}
      {open === "how" && <div className="answer-open"><ChainDetails chain={shown} onAdjust={onAdjust} withFit={false} /></div>}

      {offers.length > 0 && (
        <div className="answer-others">
          {offers.map(({ chain, kicker }) => (
            <button key={kicker} className={shown.id === chain.id ? "on" : ""} aria-pressed={shown.id === chain.id}
                    onClick={() => look(shown.id === chain.id ? null : chain.id)}>
              <span>{kicker} · {plural(chain.inputs.length, "input")}</span>
              <strong>{chain.label}</strong>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
