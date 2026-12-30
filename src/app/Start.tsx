import { Bot, Check, Mail, RefreshCw } from "lucide-react";
import type { Overview } from "../core/backend";
import { Button, type Icon, Logo } from "../core/ui";
import type { SourcesTab } from "../sources/ConnectionsPage";
import { sweepUnderway } from "./reading";
import "./start.css";

interface Step {
  icon: Icon;
  title: string;
  about: string;
  done: boolean;
  act: string;
  run: () => void;
}

export default function Start({ overview, goSources, check, addTask }: { overview: Overview; goSources: (tab: SourcesTab) => void; check: () => void; addTask: () => void }) {
  const ok = (id: string) => overview.sources.some((s) => s.id === id && s.state === "ok");
  const checking = sweepUnderway(overview.jobs.find((j) => j.id === "sweep"), new Date());
  const ai = overview.automationEngine.state === "ok";
  const mail = ok("mail");
  const steps: Step[] = [
    { icon: Bot, title: "Sign in to Claude Code", about: "It fills the board, under your own account. Codex can join in the chat.", done: ai, act: "See how", run: () => goSources("list") },
    { icon: Mail, title: "Connect your mail", about: "It is read on this computer. Nothing is ever sent for you.", done: mail, act: "Connect", run: () => goSources("mail") },
    { icon: RefreshCw, title: "Fill the board", about: checking ? "Reading your last two weeks. This takes a few minutes." : "The assistant reads your last two weeks and adds a card for each thing that needs you.", done: false, act: "Check now", run: check },
  ];
  const next = steps.findIndex((s) => !s.done);
  return (
    <section className="start" aria-label="Getting started">
      <header>
        <Logo size={128} waiting={checking} />
        <h2>{checking ? "Filling your board" : "Let's fill your board"}</h2>
      </header>
      <ol>
        {steps.map(({ icon: Glyph, ...s }, i) => (
          <li key={s.title} data-done={s.done || undefined}>
            <span className="start-mark">{s.done ? <Check size={16} aria-label="Done" /> : <Glyph size={16} aria-hidden />}</span>
            <span>
              <b>{s.title}</b>
              <small>{s.about}</small>
            </span>
            {!s.done && (
              <Button size="small" kind={i === next ? "primary" : "secondary"} loading={s.run === check && checking} disabled={s.run === check && !ai} onClick={s.run}>
                {s.act}
              </Button>
            )}
          </li>
        ))}
      </ol>
      <p className="sub">
        Or{" "}
        <button type="button" className="link" onClick={addTask}>
          add a task yourself
        </button>
        .
      </p>
    </section>
  );
}
