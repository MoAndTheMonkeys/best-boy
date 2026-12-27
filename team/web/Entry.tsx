import { useCallback, useEffect, useState } from "react";
import { Button } from "../../src/core/ui";
import { listed } from "../../src/share/team";
import { type Api, type Me, Refused } from "./api";
import Gate from "./Gate";
import TeamApp from "./TeamApp";
import { POLL_MS } from "./useTeam";

const JOIN = "bestboy.join";
const TEAM = "bestboy.team";
const SIGN_IN = "/api/login";

export function keepJoinLink() {
  const token = new URLSearchParams(location.hash.slice(1)).get("join");
  if (!token) return;
  sessionStorage.setItem(JOIN, token);
  history.replaceState(null, "", location.pathname);
}

type State = { kind: "loading" } | { kind: "out"; text: string; again?: boolean } | { kind: "stopped"; text: string } | { kind: "stuck"; text: string } | { kind: "in"; me: Me };

export default function Entry({ api }: { api: Api }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [team, setTeam] = useState(() => sessionStorage.getItem(TEAM) ?? "");
  const [refused, setRefused] = useState("");

  const load = useCallback(async () => {
    try {
      await api.me();
      const token = sessionStorage.getItem(JOIN);
      if (token) {
        sessionStorage.removeItem(JOIN);
        await api.run({ name: "join", args: { token } }).catch((failure: Error) => setRefused(failure.message));
      }
      setState({ kind: "in", me: await api.me() });
    } catch (failure) {
      if (failure instanceof Refused && failure.status === 401) setState({ kind: "out", text: "" });
      else setState({ kind: "stopped", text: failure instanceof Error ? failure.message : String(failure) });
    }
  }, [api]);
  useEffect(() => void load(), [load]);

  const waiting = state.kind === "in" && !state.me.teams.length && state.me.waiting.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void api.me().then((me) => setState({ kind: "in", me }), () => undefined), POLL_MS);
    return () => clearInterval(timer);
  }, [api, waiting]);

  const onLost = useCallback(
    (reason: Refused) => {
      if (reason.status === 401) {
        const again = /again/.test(reason.message);
        setState({ kind: "out", text: again ? "Sign in once more to confirm it is you, then repeat that step." : "You were signed out.", again });
      }
      else void load();
    },
    [load],
  );
  const choose = (next: string) => {
    sessionStorage.setItem(TEAM, next);
    setTeam(next);
  };
  const leave = () =>
    void api.leave().then(
      () => setState({ kind: "out", text: "You are signed out." }),
      (failure) => setState(failure instanceof Refused && failure.status === 401 ? { kind: "out", text: "You are signed out." } : { kind: "stuck", text: failure instanceof Error ? failure.message : String(failure) }),
    );

  if (state.kind === "loading") return <div aria-busy="true" />;
  if (state.kind === "out") {
    return (
      <Gate title="Your team's board" signIn={state.again ? `${SIGN_IN}?again=1` : SIGN_IN}>
        <p>{state.text || "Sign in with your team's account. This page sees your name and address, never your mail, files or calendar."}</p>
      </Gate>
    );
  }
  if (state.kind === "stopped") {
    return (
      <Gate title="The board cannot open" again={() => void load()}>
        <p role="alert">{state.text}</p>
      </Gate>
    );
  }
  if (state.kind === "stuck") {
    return (
      <Gate title="You may still be signed in">
        <p role="alert">Signing out did not work. {state.text}</p>
        <Button onClick={leave}>Try signing out again</Button>
        <Button kind="secondary" onClick={() => void load()}>
          Back to the board
        </Button>
      </Gate>
    );
  }
  const { me } = state;
  const current = me.teams.find((t) => t.id === team) ?? me.teams[0];
  if (current || me.admin) {
    return <TeamApp key={current?.id ?? "none"} api={api} me={me} team={current?.id ?? ""} choose={choose} onLost={onLost} refreshMe={() => void load()} leave={leave} />;
  }
  if (me.waiting.length) {
    return (
      <Gate title="Waiting for the head to let you in" again={() => void load()}>
        <p>
          You asked to join {listed(me.waiting.map((t) => t.name))} as <bdi>{me.name}</bdi> ({me.account}). This page opens the board once you are in.
        </p>
      </Gate>
    );
  }
  return (
    <Gate title="Ask your team for a link" again={() => void load()}>
      <p>
        You are signed in as <bdi>{me.name}</bdi> ({me.account}), and you are not in a team yet. {refused || "The head of your team can send you a link to join."}
      </p>
      <p className="sub">
        Setting this server up? Your account ID is <code>{me.id}</code>.
      </p>
    </Gate>
  );
}
