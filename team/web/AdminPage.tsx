import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Copy, Link, Plus } from "lucide-react";
import { plural } from "../../src/core/model";
import { Button, Check } from "../../src/core/ui";
import { type Command, listed } from "../../src/share/team";
import { type Api, Refused, type TeamSummary } from "./api";
import { Asking } from "./PeoplePage";
import { POLL_MS } from "./useTeam";

export default function AdminPage({ api, onTeams, onLost }: { api: Api; onTeams: () => void; onLost: (reason: Refused) => void }) {
  const [teams, setTeams] = useState<TeamSummary[] | null>(null);
  const [name, setName] = useState("");
  const [mine, setMine] = useState(false);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const load = useCallback(() => api.teams().then(setTeams, (e: Error) => setError(e.message)), [api]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void (!document.hidden && load()), POLL_MS);
    return () => clearInterval(timer);
  }, [load]);
  const act = async (work: () => Promise<unknown>) => {
    setError("");
    try {
      await work();
    } catch (failure) {
      if (failure instanceof Refused && failure.status === 401) return onLost(failure);
      setError(failure instanceof Error ? failure.message : String(failure));
    }
    await load();
    onTeams();
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    void act(async () => {
      await api.run({ name: "newTeam", args: { name: name.trim(), mine } });
      setName("");
    });
  };
  const answer = async (command: Command, team: string) => {
    try {
      return await api.run(command, team);
    } catch (failure) {
      if (failure instanceof Refused && failure.status === 401) onLost(failure);
      throw failure instanceof Error ? failure.message : failure;
    } finally {
      await load();
    }
  };
  const headLink = (team: string) =>
    act(async () => {
      const { token } = await api.run({ name: "headLink", args: {} }, team);
      setLinks((old) => ({ ...old, [team]: `${location.origin}/#join=${token}` }));
    });
  return (
    <div className="page-scroll team-page">
      <section className="team-box" aria-label="Teams">
        <h2>Teams</h2>
        <p>One team for each department. You see its name, its head and how many people it has. You do not see its cards unless its head adds you.</p>
        <ul>
          {teams?.map((team) => (
            <li key={team.id} data-team={team.name}>
              <div className="team-row">
                <span className="team-name">
                  <bdi>{team.name}</bdi>
                  <small>{team.heads.length ? `${listed(team.heads)} · ${plural(team.people, "person", "people")}` : "No head yet"}</small>
                </span>
                {links[team.id] ? (
                  <>
                    <input readOnly aria-label={`Head link for ${team.name}`} value={links[team.id]} onFocus={(e) => e.target.select()} />
                    <Button size="small" icon={Copy} onClick={() => void navigator.clipboard.writeText(links[team.id])}>
                      Copy
                    </Button>
                  </>
                ) : (
                  <Button size="small" kind="secondary" icon={Link} onClick={() => void headLink(team.id)}>
                    Link for the head
                  </Button>
                )}
              </div>
              <Asking people={team.asking.map((p) => ({ ...p, role: "lead" }))} run={(command) => answer(command, team.id)} />
            </li>
          ))}
        </ul>
        <form className="team-row" onSubmit={add}>
          <input aria-label="New team name" placeholder="New team, for example Marketing" value={name} onChange={(e) => setName(e.target.value)} />
          <label className="team-check">
            <Check label="I lead this team" checked={mine} onChange={() => setMine(!mine)} /> I lead this team
          </label>
          <Button type="submit" size="small" icon={Plus} disabled={!name.trim()}>
            Add team
          </Button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
