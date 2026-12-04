import { CARDS } from "../entries";

export type Entry = "challenge" | "software" | "data" | "ontology";

type Props = {
  selected: Entry | null;            // the entry being used (null: the start page)
  onChoose: (entry: Entry) => void;
};

// The three situations, in the top bar.
export default function EntryCards({ selected, onChoose }: Props) {
  return (
    <nav className="topnav" aria-label="Starting points">
      {CARDS.filter((card) => card.id !== "ontology").map((card) => (
        <button key={card.id} className={selected === card.id ? "on" : ""} aria-label={card.title}
                aria-current={selected === card.id ? "page" : undefined} title={card.text} onClick={() => onChoose(card.id)}>
          <span className="long">{card.title}</span>
          <span className="short">{card.short}</span>
        </button>
      ))}
    </nav>
  );
}
