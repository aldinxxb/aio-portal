import { useEffect, useRef, useState, type ReactNode } from "react";

// A page over the page: the browser's own modal dialog (Esc closes it, the focus stays inside).
// A click on the dimmed backdrop closes it too. Its content is only built while it is open.
export default function Popup({ open, onClose, title, hint, children }: {
  open: boolean; onClose: () => void; title: ReactNode; hint?: ReactNode; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const page = document.documentElement, was = page.style.overflow;
    page.style.overflow = "hidden";                         // the page behind does not scroll
    return () => { page.style.overflow = was; };
  }, [open]);
  return (
    <dialog ref={ref} className="popup" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="popup-frame">
        <header className="popup-head">
          <div>
            <h2>{title}</h2>
            {hint && <p>{hint}</p>}
          </div>
          <button className="popup-close" onClick={onClose} title="Close (Esc)" aria-label="Close">×</button>
        </header>
        <div className="popup-body">{open && children}</div>
      </div>
    </dialog>
  );
}

// The line that opens the comparison of every workflow in a pop-up. With nothing to recommend,
// the comparison is the answer: it is shown in the page instead.
export function CompareAll({ count, hint, inline, tile, open, onOpen, children }: {
  count: number; hint: string; inline?: boolean;
  tile?: boolean;                                         // a small card, beside the other workflows offered
  open?: boolean; onOpen?: (open: boolean) => void;       // to open it from elsewhere
  children: ReactNode;
}) {
  const [own, setOwn] = useState(false);
  const shown = open ?? own, show = onOpen ?? setOwn;
  const title = `Compare all ${count} workflow${count === 1 ? "" : "s"}`;
  if (inline) return <section className="compare-inline"><h3>{title}</h3>{children}</section>;
  const popup = <Popup open={shown} onClose={() => show(false)} title={title} hint={hint}>{children}</Popup>;
  if (tile) return (
    <>
      <button className="compare-tile" onClick={() => show(true)} aria-haspopup="dialog">
        <span>{count === 1 ? "The only workflow" : `All ${count} workflows`}</span>
        <strong>Compare them side by side</strong>
      </button>
      {popup}
    </>
  );
  return (
    <>
      <button className="compare-open" onClick={() => show(true)} aria-haspopup="dialog">
        <span className="compare-icon" aria-hidden="true"><i /><i /><i /></span>
        <span className="compare-text"><strong>{title}</strong><span>{hint}</span></span>
        <span className="compare-go">Open</span>
      </button>
      {popup}
    </>
  );
}
