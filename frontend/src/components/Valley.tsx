import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Dials, Spot } from "../valley/places";
import type { Stage } from "../valley/valley.js";
import { kept, posterKey } from "../valley/keep.js";

// The living valley behind the start page and the results. Pages say what it shows (a view):
// how the water stands, and the marks to place on it.
export type Mark = {
  id: string; spot: Spot; label: string;
  line?: string;                 // a few words more, shown on hover
  icon?: ReactNode; number?: number;
  shift?: number;                // sideways, when several marks share a spot
  on?: boolean;
  onPick?: () => void; onHover?: (over: boolean) => void;
};
export type ValleyView = { scene: string | null; see: Partial<Dials>; focus: Spot | null; zoom: number; marks: Mark[] };
export const EMPTY_VIEW: ValleyView = { scene: null, see: {}, focus: null, zoom: 1, marks: [] };

export default function Valley({ view }: { view: ValleyView }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const nodes = useRef(new Map<string, HTMLButtonElement>());
  const marks = useRef(view.marks);
  marks.current = view.marks;
  const [stage, setStage] = useState<Stage | null>(null);
  const [failed, setFailed] = useState(false);
  const [poster, setPoster] = useState<string | null>(null);

  // the picture of the valley kept from the last visit in a window this size: shown at once
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    let url: string | null = null, gone = false;
    kept(posterKey(c.clientWidth, c.clientHeight)).then((blob) => {
      if (gone || !(blob instanceof Blob)) return;
      url = URL.createObjectURL(blob);
      setPoster(url);
    });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, []);

  useEffect(() => {
    let mine: Stage | null = null, gone = false;
    // the 3D library is only loaded where the valley is shown
    import("../valley/valley.js").then(({ at, start }) => {
      if (gone || !canvas.current) return;
      return start(canvas.current, (project) => {
        for (const m of marks.current) {
          const node = nodes.current.get(m.id);
          if (!node) continue;
          const [x, y] = project(at(m.spot));
          node.style.transform = `translate(${(x + (m.shift ?? 0)).toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) translateY(-27px)`;
        }
      }).then((ready) => {
        if (gone) { ready.stop(); return; }
        mine = ready;
        setStage(ready);
      });
    }).catch(() => setFailed(true));       // no 3D here: the same choices are shown as a list
    return () => { gone = true; mine?.stop(); };
  }, []);

  const dials = JSON.stringify(view.see), aim = JSON.stringify([view.focus, view.zoom]);
  useEffect(() => { stage?.set(JSON.parse(dials)); }, [stage, dials]);
  useEffect(() => { const [spot, zoom] = JSON.parse(aim); stage?.focus(spot, zoom); }, [stage, aim]);

  return (
    <div className={`valley is-${view.scene ?? "calm"}${failed ? " no-3d" : ""}${stage || failed ? " ready" : ""}`}>
      {poster && !failed && <img className="valley-poster" src={poster} alt="" aria-hidden="true" />}
      <canvas ref={canvas} aria-hidden="true" />
      {view.marks.map((m) => (
        <button key={m.id} ref={(n) => { if (n) nodes.current.set(m.id, n); else nodes.current.delete(m.id); }}
                className={`pin${m.number ? " num" : ""}${m.on ? " on" : ""}`} aria-label={m.number ? `Step ${m.number}: ${m.label}` : undefined}
                onClick={m.onPick} onPointerEnter={() => m.onHover?.(true)} onPointerLeave={() => m.onHover?.(false)}
                onFocus={() => m.onHover?.(true)} onBlur={() => m.onHover?.(false)}>
          {m.number ?? <>{m.icon}<span>{m.label}{m.line && <small>{m.line}</small>}</span></>}
        </button>
      ))}
    </div>
  );
}
