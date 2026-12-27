import { useState } from "react";
import { Button } from "../core/ui";
import type { TeamLink as Link } from "../share/useShareDesk";

export default function TeamLink({ team }: { team: Link }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
      setCode("");
    } catch (failure) {
      setError(String(failure));
    }
    setBusy(false);
  };
  const said = error || team.error;
  return (
    <section className="tool" aria-label="Team">
      <div className="tool-head">
        <h2>Team</h2>
        <span className="sub">Share single cards with your team. Every other card stays on this computer.</span>
      </div>
      {team.site ? (
        <div className="tool-form">
          <p>
            Connected to <b>{new URL(team.site).host}</b>
            {team.desk && (
              <>
                {" "}
                as <bdi>{team.desk.me.name}</bdi>
              </>
            )}
          </p>
          <Button size="small" kind="secondary" loading={busy} onClick={() => void act(team.leave)}>
            Disconnect this computer
          </Button>
        </div>
      ) : (
        <form className="tool-form" onSubmit={(e) => (e.preventDefault(), void act(() => team.connect(code)))}>
          <input aria-label="Connection code" placeholder="Paste the code from the team page: People, Connect a computer" value={code} onChange={(e) => setCode(e.target.value)} />
          <Button type="submit" size="small" kind="secondary" loading={busy} disabled={!code.trim()}>
            Connect
          </Button>
        </form>
      )}
      {said && (
        <p className="error" role="alert">
          {said}
        </p>
      )}
    </section>
  );
}
