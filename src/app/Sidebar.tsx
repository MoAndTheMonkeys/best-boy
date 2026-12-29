import { Bot, Cable, CircleCheckBig, Clapperboard, Columns3, Download, UsersRound, Waypoints } from "lucide-react";
import { needsFix, type Overview } from "../core/backend";
import { projectColor } from "../core/colors";
import type { Icon } from "../core/ui";
import type { Filter } from "../core/useFilter";
import type { AppUpdate } from "../core/useUpdate";
import LookPicker from "./LookPicker";
import { Logo } from "../core/ui";

export type Page = "board" | "mind" | "slate" | "done" | "sources" | "shared";

export const PAGES: { id: Page; label: string; title: string; icon: Icon }[] = [
  { id: "board", label: "Board", title: "Today", icon: Columns3 },
  { id: "mind", label: "Mind", title: "Mind", icon: Waypoints },
  { id: "slate", label: "Slate", title: "Slate", icon: Clapperboard },
  { id: "done", label: "Done", title: "Done", icon: CircleCheckBig },
  { id: "sources", label: "Sources", title: "Sources", icon: Cable },
  { id: "shared", label: "Shared", title: "Shared", icon: UsersRound },
];

const STATE_WORD: Record<string, string> = {
  ok: "All sources connected",
  warn: "A source needs a look",
  bad: "A source is down",
  off: "Not checked yet",
};

export default function Sidebar({
  pages,
  page,
  go,
  overview,
  filter,
  filtering,
  update,
  onAutonomous,
  inert,
}: {
  pages: typeof PAGES;
  page: Page;
  go: (page: Page) => void;
  overview: Overview | null;
  filter: Filter;
  filtering: boolean;
  update: AppUpdate;
  onAutonomous: () => void;
  inert: boolean;
}) {
  const needs = overview?.sources.filter(needsFix).length ?? 0;
  const state = overview?.summary ?? "off";
  const stateText = needs > 1 ? `${needs} sources need a look` : STATE_WORD[state];
  return (
    <aside className="side" inert={inert}>
      <div className="side-brand">
        <Logo />
        <span>Best Boy</span>
      </div>
      <nav aria-label="Pages">
        {pages.map(({ id, label, icon: Glyph }, i) => (
          <button
            key={id}
            className="side-item"
            aria-current={page === id ? "page" : undefined}
            aria-label={label}
            title={`${label} (⌘${i + 1})${id === "sources" && overview ? `: ${stateText}` : ""}`}
            onClick={() => go(id)}
          >
            <Glyph size={17} aria-hidden />
            <span>{label}</span>
            {id === "sources" && overview && <i className={`side-state s-${state}`} />}
          </button>
        ))}
      </nav>
      {filtering && filter.projects.length > 0 && (
        <div className="side-projects" role="toolbar" aria-label="Projects">
          <h2>Projects</h2>
          <button className="side-item project" aria-pressed={!filter.active.length} onClick={filter.clearProjects}>
            <i className="dot c-gray" />
            <span>All projects</span>
            <b>{filter.openTotal}</b>
          </button>
          {filter.projects.map((p) => (
            <button key={p} className={`side-item project c-${projectColor(p)}`} aria-pressed={filter.active.includes(p)} title={p} onClick={() => filter.toggleProject(p)}>
              <i className="dot" />
              <span dir="auto">{p}</span>
              <b>{filter.openIn(p)}</b>
            </button>
          ))}
        </div>
      )}
      <LookPicker />
      <button className="side-item side-auto" onClick={onAutonomous} aria-pressed={!!overview?.autonomous} aria-label="Autonomous mode" title="Autonomous mode">
        <Bot size={17} aria-hidden />
        <span>Autonomous</span>
        <b>{overview?.autonomous ? "On" : "Off"}</b>
      </button>
      {update.ready && (
        <button className="side-item side-update" onClick={() => void update.install()} disabled={update.installing} aria-label={`Update to ${update.ready}`} title={`Install ${update.ready} and restart Best Boy`}>
          <Download size={17} aria-hidden />
          <span>{update.installing ? "Updating…" : `Update to ${update.ready}`}</span>
        </button>
      )}
    </aside>
  );
}
