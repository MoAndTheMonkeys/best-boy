import { createContext, useContext, useState } from "react";
import { Eye, UserRound } from "lucide-react";
import type { CardView } from "../../src/core/model";
import { Button, Check } from "../../src/core/ui";
import Picker from "../../src/home/Picker";
import { AUDIENCES, type Audience, type Command, type Reach, type Snapshot, type TeamCard, listed, reachOf, whoSees } from "../../src/share/team";

export interface Sharing {
  me: string;
  data: Snapshot;
  run: (command: Command) => Promise<unknown>;
}
export const SharingContext = createContext<Sharing | null>(null);

const NOBODY = "nobody";

export default function Who({ c }: { c: CardView }) {
  const sharing = useContext(SharingContext);
  const card = sharing?.data.cards.find((x) => x.id === c.id);
  return sharing && card ? <Shown key={card.revision} {...sharing} card={card} /> : null;
}

function Shown({ me, data, run, card }: Sharing & { card: TeamCard }) {
  const [reach, setReach] = useState(() => reachOf(card));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = (id?: string) => (id === me ? "You" : ([...data.people, ...card.readers].find((p) => p.id === id)?.name ?? "Nobody"));
  if (card.rights !== "all") {
    return (
      <section className="who" aria-label="People">
        <h3>People</h3>
        <p>
          From <bdi>{name(card.steward.id) === "Nobody" ? card.steward.name : name(card.steward.id)}</bdi>
          {card.assignee && (
            <>
              {" · "}
              <bdi>{card.assignee.id === me ? "You are" : `${card.assignee.name} is`}</bdi> on it
            </>
          )}
        </p>
      </section>
    );
  }
  const project = data.projects.find((p) => p.name === card.project);
  const inProject = data.role === "lead" || !!project?.people.includes(me);
  const byGuest = data.people.find((p) => p.id === card.steward.id)?.role === "guest";
  const audiences = Object.entries(AUDIENCES).filter(([id]) => id === "named" || (!byGuest && (id !== "project" || inProject || card.audience === "project")));
  const seen = (r: Reach) => whoSees(r, card.steward.id, project, data.people).map((p) => p.id);
  const before = seen(reachOf(card));
  const after = seen(reach);
  const gains = after.filter((id) => !before.includes(id)).map(name);
  const loses = before.filter((id) => !after.includes(id)).map(name);
  const changed = JSON.stringify(reach) !== JSON.stringify(reachOf(card));
  const others = data.people.filter((p) => p.id !== card.steward.id && p.id !== reach.assignee);
  const save = async () => {
    setBusy(true);
    try {
      await run({ name: "editCard", args: { cardId: card.id, revision: card.revision, patch: { assignee: reach.assignee ?? null, audience: reach.audience, readers: reach.readers } } });
    } catch (failure) {
      setError(`Not saved: ${String(failure)}`);
      setBusy(false);
    }
  };
  return (
    <section className="who" aria-label="People">
      <h3>People</h3>
      <div className="card-picks">
        <Picker
          icon={UserRound}
          label="Who does it"
          shown={reach.assignee ? name(reach.assignee) : "Nobody yet"}
          value={reach.assignee ?? NOBODY}
          choices={[{ id: NOBODY, label: "Nobody yet" }, ...data.people.map((p) => ({ id: p.id, label: name(p.id) }))]}
          pick={(id) => setReach({ ...reach, assignee: id === NOBODY ? undefined : id, readers: reach.readers.filter((r) => r !== id) })}
        />
        <Picker icon={Eye} label="Who sees it" shown={AUDIENCES[reach.audience]} value={reach.audience} choices={audiences.map(([id, label]) => ({ id, label }))} pick={(id) => setReach({ ...reach, audience: id as Audience })} />
      </div>
      {others.length > 0 && reach.audience !== "team" && (
        <details className="who-more">
          <summary>Also show it to {reach.readers.length ? listed(reach.readers.map(name)) : "someone else"}</summary>
          {others.map((p) => (
            <label key={p.id} className="share-row">
              <Check label={`Show it to ${p.name}`} checked={reach.readers.includes(p.id)} onChange={() => setReach({ ...reach, readers: reach.readers.includes(p.id) ? reach.readers.filter((r) => r !== p.id) : [...reach.readers, p.id] })} />
              <bdi>{p.name}</bdi>
            </label>
          ))}
        </details>
      )}
      <p className="sub">{after.length === 1 && after[0] === me ? "Only you can see this card" : `Seen by ${listed(after.map(name))}`}</p>
      {changed && (
        <div className="who-change" role="status">
          {gains.length > 0 && <p>Will see it from now: {listed(gains)}</p>}
          {loses.length > 0 && <p>Will stop seeing it: {listed(loses)}</p>}
          <div className="actions">
            <Button size="small" kind="quiet" onClick={() => setReach(reachOf(card))}>
              Cancel
            </Button>
            <Button size="small" loading={busy} onClick={() => void save()}>
              Save
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
