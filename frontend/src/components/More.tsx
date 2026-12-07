import { useState, type ReactNode } from "react";

// A part of the page kept folded until it is asked for. Its content is built on the first
// opening, then kept, so closing it loses nothing.
export default function More({ title, hint, children, startOpen = false }: {
  title: ReactNode; hint?: string; children: ReactNode; startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [built, setBuilt] = useState(startOpen);
  return (
    <section className={`more${open ? " open" : ""}`}>
      <button className="more-head" aria-expanded={open} onClick={() => { setBuilt(true); setOpen(!open); }}>
        <span className="more-mark" aria-hidden="true" />
        <span className="more-title">{title}</span>
        {hint && <span className="more-hint">{hint}</span>}
        <span className="more-toggle">{open ? "Hide" : "Show"}</span>
      </button>
      {built && <div className="more-body" hidden={!open}>{children}</div>}
    </section>
  );
}
