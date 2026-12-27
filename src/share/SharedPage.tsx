import { useContext, useState } from "react";
import type { CardView } from "../core/model";
import { plural } from "../core/model";
import { Button, Empty } from "../core/ui";
import { SeenBy } from "./Seen";
import { ShareContext, newsOf, sharedWith } from "./Sharing";
import { changedSince, sharedCard } from "./share";

export default function SharedPage({ cards, open }: { cards: CardView[]; open: (id: string) => void }) {
  const desk = useContext(ShareContext);
  const [looking, setLooking] = useState("");
  const [error, setError] = useState("");
  if (!desk) return null;
  const { shared, teams, me } = desk;
  const everyone = teams.flatMap((t) => t.people.filter((p) => p.id !== me.id).map((p) => ({ ...p, team: t })));
  const person = everyone.find((p) => `${p.team.id} ${p.id}` === looking);
  return (
    <div className="page-scroll team-page">
      <h1>Shared</h1>
      <section className="team-box" aria-label="Shared cards">
        <h2>{shared.length ? `${plural(shared.length, "card")} of yours ${shared.length === 1 ? "is" : "are"} shared` : "Nothing is shared"}</h2>
        {shared.length ? (
          <ul>
            {shared.map((s) => {
              const c = cards.find((x) => x.id === s.card);
              const changed = c ? changedSince(s.sent, sharedCard(c, s.pick, me.name)) : [];
              return (
                <li key={s.card} data-shared={s.card}>
                  <div className="team-row">
                    <span className="team-name">
                      <bdi>{s.sent.title}</bdi>
                      <small>{[`${sharedWith(s)} in ${teams.find((t) => t.id === s.team)?.name}`, newsOf(s, me.id), changed.length && `Differs from yours: ${changed.join(", ")}`].filter(Boolean).join(" · ")}</small>
                    </span>
                    {c && (
                      <Button size="small" kind="secondary" onClick={() => open(c.id)}>
                        Open
                      </Button>
                    )}
                    <Button size="small" kind="quiet" onClick={() => void desk.takeBack(s.card).then(() => setError(""), (failure) => setError(`Not taken back: ${String(failure)}`))}>
                      Take back
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title="Open a card and press Share with someone" />
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
      <section className="team-box" aria-label="Look as a person">
        <h2>Check what someone sees</h2>
        <div className="team-row">
          {everyone.map((p) => {
            const key = `${p.team.id} ${p.id}`;
            return (
              <Button key={key} size="small" kind={looking === key ? "primary" : "secondary"} aria-pressed={looking === key} onClick={() => setLooking(looking === key ? "" : key)}>
                {p.name}
              </Button>
            );
          })}
        </div>
        {person && <SeenBy key={looking} name={person.name} load={() => desk.seenAs(person.team.id, person.id)} fresh={shared} />}
      </section>
    </div>
  );
}
