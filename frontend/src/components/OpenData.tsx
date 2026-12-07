import { useEffect, useState } from "react";
import { getDatasets, type Chain, type Ref } from "../api";

// The open data that runs a workflow, put forward: how much of its input is open data, and the
// few sources that cover it, with who publishes them and where to get them.

export type Source = Ref & { url: string | null; publishers: Ref[]; provides: Ref[]; coverage?: "full" | "partial" };

const name = (item: Ref) => item.label ?? item.id;
const MAX = 3;
// "GLHYMPS - Global Hydrogeology Maps of…" reads "GLHYMPS"; the full name stays in the tooltip
const short = (text: string) => text.split(/ \(| - | – |: /)[0];

// the fewest sources that cover the inputs: each time, the one giving the most still uncovered
function cover(want: string[], pool: Source[]) {
  const left = new Set(want), picked: { source: Source; gives: Ref[] }[] = [];
  while (left.size) {
    let best: { source: Source; gives: Ref[] } | null = null;
    for (const source of pool) {
      const gives = source.provides.filter((v) => left.has(v.id));
      if (gives.length > (best?.gives.length ?? 0) || (best && gives.length === best.gives.length && source.coverage === "full" && best.source.coverage !== "full")) best = { source, gives };
    }
    if (!best) break;
    picked.push(best);
    best.gives.forEach((v) => left.delete(v.id));
  }
  return { picked, left: [...left] };
}

export default function OpenData({ chain, sources }: {
  chain: Chain;
  sources?: Source[];            // the sources to choose from (those covering the study area); else all known
}) {
  const unique = (state: string) => [...new Map(chain.inputs.filter((i) => i.state === state).map((i) => [i.id, i])).values()];
  const open = unique("open_data"), have = [...unique("have"), ...unique("internal")], missing = unique("missing");
  const total = open.length + have.length + missing.length;
  const key = open.map((i) => i.id).sort().join(",");
  const [fetched, setFetched] = useState<{ key: string; sets: Source[] } | null>(null);
  useEffect(() => {
    if (sources || !key) return;
    let live = true;
    getDatasets(key.split(","))
      .then((sets) => sets.map(({ id, label, url, publishers, provides }) => ({ id, label, url, publishers, provides })))
      .catch(() => [])
      .then((sets) => { if (live) setFetched({ key, sets }); });
    return () => { live = false; };
  }, [key, sources]);
  const found = sources ?? (!key ? [] : fetched?.key === key ? fetched.sets : null);
  if (!total) return null;

  const { picked } = found ? cover(open.map((i) => i.id), found) : { picked: [] };
  const share = (n: number) => `${(n / total) * 100}%`;
  const label = (id: string) => name(open.find((i) => i.id === id) ?? { id, label: null });

  return (
    <div className={`opendata${open.length ? "" : " none"}`}>
      <div className="opendata-head">
        <span className="opendata-mark" aria-hidden="true">◎</span>
        <strong>{open.length ? (open.length === total ? "Runs on open data" : "Open data to run it") : "Data to run it"}</strong>
        <span className="opendata-count">{open.length} of {total} inputs</span>
      </div>
      <div className="opendata-bar" role="img" aria-label={`${open.length} inputs from open data, ${have.length} from your data, ${missing.length} still to find`}>
        {open.length > 0 && <span className="is-open" style={{ width: share(open.length) }} />}
        {have.length > 0 && <span className="is-have" style={{ width: share(have.length) }} />}
        {missing.length > 0 && <span className="is-missing" style={{ width: share(missing.length) }} />}
      </div>
      {(have.length > 0 || missing.length > 0) && (
        <p className="opendata-key">
          <span className="is-open">{open.length} open data</span>
          {have.length > 0 && <span className="is-have">{have.length} yours</span>}
          {missing.length > 0 && <span className="is-missing">{missing.length} to find: {missing.map(name).join(", ")}</span>}
        </p>
      )}
      {open.length > 0 && found === null && <p className="opendata-wait">Finding the sources…</p>}
      {picked.length > 0 && (
        <ul className="opendata-list">
          {picked.slice(0, MAX).map(({ source, gives }) => {
            const body = (
              <>
                <span className="opendata-name">{short(name(source))}{source.publishers[0] && <em>{name(source.publishers[0])}</em>}</span>
                <span className="opendata-gives">{gives.map((v) => label(v.id)).join(", ")}</span>
              </>
            );
            return (
              <li key={source.id}>
                {source.url ? <a href={source.url} target="_blank" rel="noreferrer" title={`${name(source)}: open the source`}>{body}<span className="opendata-go" aria-hidden="true">↗</span></a> : <div>{body}</div>}
              </li>
            );
          })}
          {picked.length > MAX && <li className="opendata-more">and {picked.length - MAX} more source{picked.length - MAX > 1 ? "s" : ""} in the set-up</li>}
        </ul>
      )}
    </div>
  );
}
