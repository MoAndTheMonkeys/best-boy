import { useState } from "react";
import { Copy, Link, UserRoundPlus } from "lucide-react";
import { Button, Segments } from "../../src/core/ui";
import { type Command, type Member, ROLES, type Role, type Snapshot, listed } from "../../src/share/team";
import { SeenBy } from "../../src/share/Seen";
import type { Api, Result } from "./api";
import Computer from "./Computer";

type Run = (command: Command) => Promise<Result>;

function useSaving(run: Run) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (name: string, args: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      return await run({ name, args });
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  };
  return { save, error, busy };
}

function Invite({ run }: { run: Run }) {
  const { save, error, busy } = useSaving(run);
  const [role, setRole] = useState<Role>("member");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const make = async () => {
    const made = await save("invite", { role });
    if (made?.token) setLink(`${location.origin}/#join=${made.token}`);
    setCopied(false);
  };
  return (
    <section className="team-box" aria-label="Invite">
      <h2>Bring someone in</h2>
      <p>Send this link yourself. Opening it only asks to join: you see their name and work address here, then let them in. It works for 7 days.</p>
      <div className="team-row">
        <Segments label="Join as" value={role} options={[["member", "Member"], ["guest", "Guest"]] as const} onChange={(next) => (setRole(next), setLink(""))} />
        <span className="sub">{role === "guest" ? "Sees only cards given to them by name" : "Also sees cards shown to a project or the whole team"}</span>
      </div>
      {link ? (
        <div className="team-row">
          <input readOnly aria-label="Join link" value={link} onFocus={(e) => e.target.select()} />
          <Button size="small" icon={Copy} onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
      ) : (
        <Button size="small" icon={Link} loading={busy} onClick={() => void make()}>
          Make a link
        </Button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

export function Asking({ people, run }: { people: Member[]; run: Run }) {
  const { save, error, busy } = useSaving(run);
  if (!people.length) return null;
  return (
    <section className="team-box is-new" aria-label="Asking to join">
      <h2>Asking to join</h2>
      {people.map((p) => (
        <div key={p.id} className="team-row" data-asking={p.id}>
          <UserRoundPlus size={16} aria-hidden />
          <span className="team-name">
            <bdi>{p.name}</bdi>
            <small>{p.account}, as {ROLES[p.role].toLowerCase()}</small>
          </span>
          <Button size="small" kind="quiet" disabled={busy} onClick={() => void save("answerJoin", { personId: p.id, role: p.role, yes: false })}>
            Not them
          </Button>
          <Button size="small" disabled={busy} onClick={() => void save("answerJoin", { personId: p.id, role: p.role, yes: true })}>
            Let in
          </Button>
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function PersonRow({ p, me, lead, run, look, looking }: { p: Member; me: string; lead: boolean; run: Run; look: () => void; looking: boolean }) {
  const { save, error, busy } = useSaving(run);
  const [asked, setAsked] = useState(false);
  return (
    <li data-person={p.id}>
      <div className="team-row">
        <span className="team-name">
          <bdi>{p.name}</bdi>
          <small>{[p.id === me ? "You" : "", ROLES[p.role], p.account].filter(Boolean).join(" · ")}</small>
        </span>
        {p.id !== me && (
          <Button size="small" kind="secondary" aria-pressed={looking} onClick={look}>
            {looking ? "Hide" : "What they see from me"}
          </Button>
        )}
        {lead && p.id !== me && (
          <>
            <select aria-label={`Role of ${p.name}`} value={p.role} disabled={busy} onChange={(e) => void save("setRole", { personId: p.id, role: e.target.value })}>
              {(Object.keys(ROLES) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLES[r]}
                </option>
              ))}
            </select>
            <Button size="small" kind="quiet" onClick={() => setAsked(true)}>
              Remove
            </Button>
          </>
        )}
      </div>
      {asked && (
        <div className="who-change" role="group" aria-label={`Remove ${p.name}?`}>
          <p>
            <bdi>{p.name}</bdi> loses this team at once. Cards they gave to others pass to you. Cards only they could see stay hidden.
          </p>
          <div className="actions">
            <Button size="small" kind="quiet" onClick={() => setAsked(false)}>
              Keep them
            </Button>
            <Button size="small" kind="danger" loading={busy} onClick={() => void save("remove", { personId: p.id })}>
              Remove <bdi>{p.name}</bdi>
            </Button>
          </div>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </li>
  );
}

export default function PeoplePage({ me, team, data, api, run }: { me: string; team: string; data: Snapshot; api: Api; run: Run }) {
  const [looking, setLooking] = useState("");
  const lead = data.role === "lead";
  const person = data.people.find((p) => p.id === looking);
  return (
    <div className="page-scroll team-page">
      {lead && <Asking people={data.asking} run={run} />}
      <section className="team-box" aria-label="People">
        <h2>People</h2>
        <ul>
          {data.people.map((p) => (
            <PersonRow key={p.id} p={p} me={me} lead={lead} run={run} looking={looking === p.id} look={() => setLooking(looking === p.id ? "" : p.id)} />
          ))}
        </ul>
      </section>
      {person && <SeenBy key={person.id} name={person.name} load={() => api.seenAs(team, person.id)} fresh={data.change} />}
      {data.projects.length > 0 && (
        <section className="team-box" aria-label="Projects">
          <h2>Who is in each project</h2>
          <ul>
            {data.projects.map((project) => (
              <li key={project.id} data-project={project.name}>
                <ProjectRow project={project} data={data} lead={lead} run={run} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {lead && <Invite run={run} />}
      <Computer api={api} />
    </div>
  );
}

function ProjectRow({ project, data, lead, run }: { project: Snapshot["projects"][number]; data: Snapshot; lead: boolean; run: Run }) {
  const { save, error, busy } = useSaving(run);
  const inside = data.people.filter((p) => project.people.includes(p.id));
  const outside = data.people.filter((p) => p.role !== "guest" && !project.people.includes(p.id));
  const put = (personId: string, on: boolean) => void save("projectPerson", { projectId: project.id, personId, on });
  return (
    <>
      <div className="team-row">
        <span className="team-name">
          <bdi>{project.name}</bdi>
          <small>{inside.length ? listed(inside.map((p) => p.name)) : "Nobody yet"}</small>
        </span>
        {lead && (
          <select aria-label={`Change who is in ${project.name}`} value="" disabled={busy} onChange={(e) => put(e.target.value.slice(1), e.target.value.startsWith("+"))}>
            <option value="">Change</option>
            {outside.map((p) => (
              <option key={p.id} value={`+${p.id}`}>
                Add {p.name}
              </option>
            ))}
            {inside.map((p) => (
              <option key={p.id} value={`-${p.id}`}>
                Take out {p.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
