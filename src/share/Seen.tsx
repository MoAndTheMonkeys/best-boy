import { useEffect, useRef, useState } from "react";
import type { CardView } from "../core/model";
import { plural } from "../core/model";
import { Brief, briefOf, NextStep } from "../home/Brief";
import { EntryMeta } from "../home/Story";
import TaskLine from "../home/TaskLine";
import { type TeamCard, toCard } from "./team";
import "./share.css";

const nothing = () => Promise.resolve();

export function CardAsSeen({ c }: { c: CardView }) {
  const now = new Date();
  return (
    <article className="as-seen" inert>
      <ul className="lines">
        <TaskLine c={c} now={now} written={now} emit={nothing} open={() => undefined} project />
      </ul>
      <NextStep c={c} />
      <Brief rows={briefOf(c)} />
      {c.body && (
        <p className="card-text" dir="auto">
          {c.body}
        </p>
      )}
      {c.link && <p className="card-source">{c.link}</p>}
      {c.answer && <p className="card-text" dir="auto">Answered: {c.answer}</p>}
      {c.notes.map((note) => (
        <div key={note.id}>
          <EntryMeta note={note} />
          <p className="entry-text" dir="auto">
            {note.text}
          </p>
        </div>
      ))}
    </article>
  );
}

export function SeenBy({ name, load, fresh }: { name: string; load: () => Promise<TeamCard[]>; fresh: unknown }) {
  const [cards, setCards] = useState<TeamCard[] | null>(null);
  const [error, setError] = useState("");
  const read = useRef(load);
  useEffect(() => {
    read.current = load;
  });
  useEffect(() => {
    let current = true;
    void read.current().then(
      (next) => current && (setCards(next), setError("")),
      (failure) => current && (setCards(null), setError(String(failure))),
    );
    return () => {
      current = false;
    };
  }, [fresh]);
  if (error) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  }
  return cards && <Seen name={name} cards={cards.map((card) => toCard(card, ""))} />;
}

function Seen({ name, cards }: { name: string; cards: CardView[] }) {
  return (
    <section className="team-box" aria-label={`What ${name} sees`}>
      <h2>
        What <bdi>{name}</bdi> sees from you
      </h2>
      <p className="sub">{cards.length ? `${plural(cards.length, "card")}, read from the server as ${name}. No other card of yours reaches them.` : `Nothing. ${name} cannot see any of your cards.`}</p>
      <div className="seen-cards">
        {cards.map((c) => (
          <CardAsSeen key={c.id} c={c} />
        ))}
      </div>
    </section>
  );
}
