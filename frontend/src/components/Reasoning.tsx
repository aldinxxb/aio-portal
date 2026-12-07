import Thumb from "./Thumb";
import type { Recommendation, Ref, Requirement } from "../api";

// How the portal reasons, in three steps read from left to right: what you asked for, the rules
// it sets, and the methods able to compute it. The map of links follows below.

const name = (item: Ref) => item.label ?? item.id;

function tagOf(requirement: Requirement): { text: string; css: string } {
  if (requirement.kind !== "method") return { text: "for information", css: "is-info" };
  return requirement.strength === "hard" ? { text: "required", css: "is-hard" } : { text: "preferred", css: "is-soft" };
}

export default function Reasoning({ result }: { result: Recommendation }) {
  const outputs = result.expected_outputs, processes = result.related_processes;
  return (
    <ol className="why-chain">
      <li className="why-step">
        <header><b>1</b><span>You asked for</span></header>
        {outputs.length === 0 && <p className="muted">No expected output chosen: every workflow of the challenge is shown.</p>}
        {outputs.map((output) => (
          <div key={output.id} className="why-output">
            <Thumb output={output.id} />
            <div>
              <strong>{name(output)}</strong>
              <span>{output.forms.map(name).join(", ") || "form not recorded"}</span>
            </div>
            {output.question && <q>{output.question}</q>}
          </div>
        ))}
        {processes.values.length > 0 && (
          <footer>
            <span className="why-label">Processes concerned</span>
            <div className="why-chips">
              {processes.values.map((p) => <span key={p.id} className={processes.primary.includes(p.id) ? "is-main" : ""}>{name(p)}</span>)}
            </div>
          </footer>
        )}
      </li>

      <li className="why-step">
        <header><b>2</b><span>The rules this sets</span></header>
        {result.requirements.length === 0 && <p className="muted">No rule: every method of the challenge stays in.</p>}
        <ul className="why-rules">
          {result.requirements.map((r) => {
            const tag = tagOf(r);
            return (
              <li key={r.id}>
                <div><strong>{r.label ?? r.id}</strong><em className={tag.css}>{tag.text}</em></div>
                {r.rationale && <p>{r.rationale}</p>}
              </li>
            );
          })}
        </ul>
      </li>

      <li className="why-step">
        <header><b>3</b><span>What can compute it</span></header>
        {outputs.flatMap((output) => output.variables.map((v) => (
          <div key={`${output.id}-${v.id}`} className="why-var">
            <span className="why-label">{name(v)}{outputs.length > 1 ? ` · for the ${name(output)}` : ""}</span>
            {v.count > 0 ? (
              <div className="why-chips is-method">
                {v.computed_by.map((m) => <span key={m.id}>{name(m)}</span>)}
                {v.count > v.computed_by.length && <span className="is-more">+{v.count - v.computed_by.length} more</span>}
              </div>
            ) : v.derivable_from.length > 0 ? (
              <p className="muted">derived from {v.derivable_from.map(name).join(", ")}</p>
            ) : (
              <p className="muted">no single method computes it: workflows chain several</p>
            )}
          </div>
        )))}
        {result.related_entities.length > 0 && (
          <footer>
            <span className="why-label">For</span>
            <div className="why-chips">{result.related_entities.map((e) => <span key={e.id}>{name(e)}</span>)}</div>
          </footer>
        )}
      </li>
    </ol>
  );
}
