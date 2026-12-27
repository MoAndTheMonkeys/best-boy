import { createContext, useContext, useState } from "react";
import { Share2, UsersRound, X } from "lucide-react";
import Popover from "../core/Popover";
import { type CardView, plural } from "../core/model";
import { Button, Check, IconButton } from "../core/ui";
import { EntryMeta } from "../home/Story";
import { dayLabel } from "../run/agenda";
import { CardAsSeen } from "./Seen";
import { type Shared, othersWhoSee, teamNotes } from "./sent";
import { type SharedCard, changedSince, choicesOf, firstPick, sharedCard } from "./share";
import { type Member, type TeamCard, listed, noteOf, toCard } from "./team";
import "./share.css";

export interface ShareTeam {
  id: string;
  name: string;
  people: Member[];
}
export interface ShareTo {
  team: string;
  person: string;
}
export interface ShareDesk {
  me: Member;
  teams: ShareTeam[];
  shared: Shared[];
  share: (card: SharedCard, to: ShareTo) => Promise<void>;
  takeBack: (card: string) => Promise<void>;
  tell: (card: string, text: string) => Promise<void>;
  finish: (card: string) => Promise<void>;
  seenAs: (team: string, person: string) => Promise<TeamCard[]>;
}

export const ShareContext = createContext<ShareDesk | null>(null);

const FULL = "Quotes are sent word for word, signatures included. Always kept private: where it came from, drafts, images, and every other card.";

export function asSeenBy(shared: SharedCard, to: Member, me: Member, before?: TeamCard): CardView {
  const story = shared.story.map((entry) => ({ id: entry.id, by: me, ...(entry.from !== me.name && { said: entry.from }), at: entry.at, text: entry.text, re: entry.re }));
  const kept = before && { lane: before.lane, answer: before.answer, doneAt: before.doneAt };
  const all = [...story, ...(before ? teamNotes(before) : [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const live: TeamCard = { ...shared, id: shared.origin, revision: 1, lane: "now", ...kept, answers: shared.answers ?? [], steward: me, assignee: to, audience: "named", readers: [], created: new Date().toISOString(), rights: "work", story: all };
  return toCard(live, to.id);
}

function SharePanel({ c, desk, old, onClose }: { c: CardView; desk: ShareDesk; old: Shared | undefined; onClose: () => void }) {
  const [team, setTeam] = useState(old?.team ?? desk.teams[0]?.id ?? "");
  const people = (desk.teams.find((t) => t.id === team)?.people ?? []).filter((p) => p.id !== desk.me.id);
  const [chosen, setChosen] = useState(old?.live.assignee?.id ?? "");
  const person = people.find((p) => p.id === chosen) ?? people[0];
  const [pick, setPick] = useState(old?.pick ?? firstPick(c));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const choices = choicesOf(c);
  const shared = sharedCard(c, pick, desk.me.name);
  const here = old?.team === team ? old : undefined;
  const others = here ? othersWhoSee(here, shared.project, person?.id) : [];
  const flip = <T,>(list: T[], id: T) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const go = async () => {
    setBusy(true);
    try {
      await desk.share(shared, { team, person: person.id });
      onClose();
    } catch (failure) {
      setError(`Not shared: ${String(failure)}`);
      setBusy(false);
    }
  };
  return (
    <Popover
      label="Share this card"
      className="share-panel"
      onClose={onClose}
      head={
        <div className="share-head">
          <h2>{old ? "Change what is shared" : "Share this card"}</h2>
          <IconButton icon={X} label="Close sharing" onClick={onClose} />
        </div>
      }
      foot={
        <div className="share-foot">
          <span className="error" role="alert">
            {error}
          </span>
          <Button icon={Share2} loading={busy} disabled={!person || !pick.title.trim()} onClick={() => void go()}>
            {person ? <>{old ? "Update for" : "Share with"} {person.name}</> : "Share"}
          </Button>
        </div>
      }
    >
      <div className="share-form">
        <div className="share-to">
          <label className="field">
            Team
            <select value={team} onChange={(e) => (setTeam(e.target.value), setChosen(""))}>
              {desk.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Person
            <select value={person?.id ?? ""} onChange={(e) => setChosen(e.target.value)}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          Title they see
          <input dir="auto" value={pick.title} onChange={(e) => setPick({ ...pick, title: e.target.value })} />
        </label>
        <fieldset>
          <legend>What they see</legend>
          {choices.map(({ id, label, text }) => (
            <label key={id} className="share-row">
              <Check label={label} checked={pick.parts.includes(id)} onChange={() => setPick({ ...pick, parts: flip(pick.parts, id) })} />
              <span>
                <b>{label}</b>
                <small dir="auto">{id === "due" ? dayLabel(c, new Date(), new Date()) : text}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {c.notes.length > 0 && (
          <fieldset>
            <legend>From the story, one by one</legend>
            {c.notes.map((n) => (
              <label key={n.id} className="share-row">
                <Check label={`Story: ${n.text.slice(0, 60)}`} checked={pick.entries.includes(n.id)} onChange={() => setPick({ ...pick, entries: flip(pick.entries, n.id) })} />
                <span>
                  <b dir="auto">{n.text}</b>
                  <small>{n.from ?? "You"}</small>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <p className="share-never">{FULL}</p>
      </div>
      <section className="share-view" aria-label="Exactly what they see">
        <h3>Exactly what {person?.name ?? "they"} will see</h3>
        {person && <CardAsSeen c={asSeenBy(shared, person, desk.me, here?.live)} />}
        {others.length > 0 && <p>{listed(others.map((p) => p.name))} can see this card too.</p>}
        {here && teamNotes(here.live).length > 0 && person?.id !== here.live.assignee?.id && <p>The team&apos;s notes stay on the card. To start clean, take it back first.</p>}
      </section>
    </Popover>
  );
}

export function newsOf(shared: Shared, me: string): string {
  const { live } = shared;
  const who = live.assignee?.name ?? "They";
  const notes = teamNotes(live).filter((entry) => entry.by.id !== me).length;
  const state = { doing: `${who} started it`, waiting: `${who} is waiting on someone`, review: `${who} says it is ready to review`, done: `${who} finished it` }[live.lane];
  return [state, live.answer && `Answered: ${live.answer}`, notes && `${plural(notes, "note")} from the team`].filter(Boolean).join(" · ");
}

export const sharedWith = ({ seenBy }: Shared) => (seenBy.length ? `Shared with ${listed(seenBy.map((p) => p.name))}` : "Nobody sees this now");

function TeamNotes({ shared, me, tell }: { shared: Shared; me: string; tell: (text: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const add = async () => {
    setBusy(true);
    setError("");
    try {
      await tell(text.trim());
      setText("");
    } catch (failure) {
      setError(`Not added: ${String(failure)}`);
    }
    setBusy(false);
  };
  return (
    <div className="team-notes">
      {teamNotes(shared.live).map((entry) => (
        <div key={entry.id}>
          <EntryMeta note={noteOf(entry, me)} />
          <p className="entry-text" dir="auto">
            {entry.text}
          </p>
        </div>
      ))}
      <form className="team-row" onSubmit={(e) => (e.preventDefault(), void add())}>
        <input dir="auto" aria-label="Note for the team" placeholder="Write a note they will see" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" size="small" kind="secondary" loading={busy} disabled={!text.trim()}>
          Add for the team
        </Button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function Sharing({ c }: { c: CardView }) {
  const desk = useContext(ShareContext);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!desk) return null;
  const old = desk.shared.find((s) => s.card === c.id);
  const changed = old ? changedSince(old.sent, sharedCard(c, old.pick, desk.me.name)) : [];
  const team = desk.teams.find((t) => t.id === old?.team)?.name;
  const act = async (work: Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work;
    } catch (failure) {
      setError(String(failure));
    }
    setBusy(false);
  };
  const to = old?.live.assignee;
  return (
    <section className="who" aria-label="Sharing">
      {old ? (
        <>
          <div className="share-state">
            <UsersRound size={16} aria-hidden />
            <p>
              <b>{sharedWith(old)}</b> in {team}
              {newsOf(old, desk.me.id) && <span className="sub"> · {newsOf(old, desk.me.id)}</span>}
            </p>
          </div>
          {changed.length > 0 && (
            <div className="who-change" role="status">
              <p>Your card now differs from what they see: {changed.join(", ")}.</p>
              <div className="actions">
                <Button size="small" loading={busy} onClick={() => (to ? void act(desk.share(sharedCard(c, old.pick, desk.me.name), { team: old.team, person: to.id })) : setOpen(true))}>
                  Update what they see
                </Button>
              </div>
            </div>
          )}
          {c.done && old.live.lane !== "done" && (
            <div className="who-change" role="status">
              <p>You finished this. It is still open for the team.</p>
              <div className="actions">
                <Button size="small" loading={busy} onClick={() => void act(desk.finish(c.id))}>
                  Finish it there too
                </Button>
              </div>
            </div>
          )}
          <TeamNotes shared={old} me={desk.me.id} tell={(text) => desk.tell(c.id, text)} />
          <div className="team-row">
            <Button size="small" kind="secondary" onClick={() => setOpen(true)}>
              Change
            </Button>
            <Button size="small" kind="secondary" loading={busy} onClick={() => void act(desk.takeBack(c.id))}>
              Take it back
            </Button>
          </div>
        </>
      ) : (
        <Button className="share-act" size="small" kind="secondary" icon={Share2} onClick={() => setOpen(true)}>
          Share with someone
        </Button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {open && <SharePanel c={c} desk={desk} old={old} onClose={() => setOpen(false)} />}
    </section>
  );
}
