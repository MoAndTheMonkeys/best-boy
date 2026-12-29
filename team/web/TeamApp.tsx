import { Suspense, lazy, useCallback, useMemo, useState } from "react";
import { CodeXml, Columns3, Clapperboard, LogOut, ShieldCheck, UsersRound, Waypoints } from "lucide-react";
import "../../src/core/base.css";
import "../../src/app/shell.css";
import "../../src/share/share.css";
import DeskHead from "../../src/app/DeskHead";
import LookPicker from "../../src/app/LookPicker";
import type { Layer } from "../../src/app/view";
import Added from "../../src/capture/Added";
import QuickCapture from "../../src/capture/QuickCapture";
import { projectColor } from "../../src/core/colors";
import { type Host, HostProvider } from "../../src/core/host";
import { LATER_LANE, urgency } from "../../src/core/model";
import { SOURCE_CODE } from "../../src/core/links";
import type { Icon } from "../../src/core/ui";
import { useFilter } from "../../src/core/useFilter";
import BoardPage from "../../src/home/BoardPage";
import CardMenu from "../../src/home/CardMenu";
import { TEAM_LANES } from "../../src/share/team";
import AdminPage from "./AdminPage";
import type { Api, Me, Refused } from "./api";
import PeoplePage from "./PeoplePage";
import { useTeam } from "./useTeam";
import Who, { SharingContext } from "./Who";
import { Logo } from "../../src/core/ui";

const MindPage = lazy(() => import("../../src/mind/MindPage"));
const SlatePage = lazy(() => import("../../src/slate/SlatePage"));
const TodoList = lazy(() => import("../../src/run/TodoList"));
const FocusRun = lazy(() => import("../../src/run/FocusRun"));

type Page = "board" | "mind" | "slate" | "people" | "admin";
const DESK: { id: Page; label: string; title: string; icon: Icon }[] = [
  { id: "board", label: "Board", title: "Board", icon: Columns3 },
  { id: "mind", label: "Mind", title: "Mind map", icon: Waypoints },
  { id: "slate", label: "Slate", title: "Slate", icon: Clapperboard },
];
const RUN_LANES = TEAM_LANES.filter((l) => l.id !== LATER_LANE);

const HOST: Host = {
  openLink: (link) => {
    if (!/^https:\/\//i.test(link)) return Promise.reject(new Error("This link does not open here"));
    window.open(link, "_blank", "noopener,noreferrer");
    return Promise.resolve("Opened in a new tab");
  },
  Sharing: Who,
};

interface TeamAppProps {
  api: Api;
  me: Me;
  team: string;
  choose: (team: string) => void;
  onLost: (reason: Refused) => void;
  refreshMe: () => void;
  leave: () => void;
}

export default function TeamApp({ api, me, team, choose, onLost, refreshMe, leave }: TeamAppProps) {
  const { data, desk, error, run, realId } = useTeam(api, me.id, team, onLost);
  const filter = useFilter(desk.cards, desk.written);
  const [page, setPage] = useState<Page>("board");
  const [openId, setOpenId] = useState<string | null>(null);
  const [layer, setLayer] = useState<Layer | null>(null);
  const [runLimit, setRunLimit] = useState<number>();
  const [added, setAdded] = useState<{ id: string; title: string } | null>(null);
  const board = useMemo(() => ({ generatedAt: desk.written.toISOString(), lanes: TEAM_LANES }), [desk.written]);
  const show = useCallback((next: Layer, limit?: number) => {
    setRunLimit(limit);
    setLayer((now) => (now === "todo" && next === "todo" ? null : next));
  }, []);
  const hideAdded = useCallback(() => setAdded(null), []);
  const sharing = useMemo(() => data && { me: me.id, data, run }, [data, me.id, run]);
  const card = desk.cards.find((c) => c.id === openId);
  const busy = layer === "capture" || layer === "run";
  const open = (id: string) => (setAdded(null), setOpenId(id));
  const view = { desk, filter, open };
  const inScope = desk.cards.filter((c) => !filter.active.length || (!!c.project && filter.active.includes(c.project)));
  const tab = DESK.find((p) => p.id === page);
  const item = (id: Page, label: string, Glyph: Icon, count = 0) => (
    <button key={id} className="side-item" aria-label={label} aria-current={page === id ? "page" : undefined} onClick={() => (setOpenId(null), setPage(id))}>
      <Glyph size={17} aria-hidden />
      <span>{label}</span>
      {count > 0 && <b className="side-count">{count}</b>}
    </button>
  );
  return (
    <HostProvider value={HOST}>
      <SharingContext value={sharing}>
        <div className="app">
          <aside className="side" inert={busy}>
            <div className="side-brand">
              <Logo />
              <span>Best Boy</span>
            </div>
            {me.teams.length > 1 && (
              <select className="side-team" aria-label="Team" value={team} onChange={(e) => (setOpenId(null), choose(e.target.value))}>
                {me.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            <nav aria-label="Pages">
              {DESK.map(({ id, label, icon }) => item(id, label, icon))}
              {data?.role !== "guest" && item("people", "People", UsersRound, data?.asking.length)}
              {me.admin && item("admin", "All teams", ShieldCheck)}
            </nav>
            {tab && filter.projects.length > 0 && page !== "slate" && (
              <div className="side-projects" role="toolbar" aria-label="Projects">
                <h2>Projects</h2>
                <button className="side-item project" aria-pressed={!filter.active.length} onClick={filter.clearProjects}>
                  <i className="dot c-gray" />
                  <span>All projects</span>
                  <b>{filter.openTotal}</b>
                </button>
                {filter.projects.map((p) => (
                  <button key={p} className={`side-item project c-${projectColor(p)}`} aria-pressed={filter.active.includes(p)} onClick={() => filter.toggleProject(p)}>
                    <i className="dot" />
                    <span dir="auto">{p}</span>
                    <b>{filter.openIn(p)}</b>
                  </button>
                ))}
              </div>
            )}
            <LookPicker />
            <a className="side-item" aria-label="Source code" href={SOURCE_CODE} target="_blank" rel="noreferrer">
              <CodeXml size={17} aria-hidden />
              <span>Source code</span>
            </a>
            <button className="side-item" onClick={leave} aria-label="Sign out" title={me.account}>
              <LogOut size={17} aria-hidden />
              <span>
                <bdi>{me.name}</bdi>
              </span>
            </button>
          </aside>
          <main className="page" inert={busy}>
            {error && (
              <div className="banner" role="alert">
                {error}
              </div>
            )}
            {tab && data && <DeskHead title={tab.title} {...view} show={show} />}
            {data ? (
              <Suspense fallback={<div className="page-loading" aria-busy="true" />}>
                {page === "board" && <BoardPage {...view} board={board} />}
                {page === "mind" && <MindPage {...view} board={board} />}
                {page === "slate" && <SlatePage {...view} board={board} />}
                {page === "people" && <PeoplePage me={me.id} team={team} data={data} api={api} run={run} />}
              </Suspense>
            ) : (
              page !== "admin" && <div className="page-loading" aria-busy="true" />
            )}
            {page === "admin" && <AdminPage api={api} onTeams={refreshMe} onLost={onLost} />}
          </main>
          {layer === "capture" && (
            <QuickCapture
              lanes={TEAM_LANES}
              projects={data?.projects.map((p) => p.name) ?? []}
              project={filter.active.length === 1 ? filter.active[0] : ""}
              emit={desk.emit}
              onAdded={(made) => {
                setAdded(made);
                setLayer(null);
              }}
              onClose={() => setLayer(null)}
            />
          )}
          <Suspense fallback={null}>
            {layer === "todo" && <TodoList cards={inScope} scope={filter.active} written={desk.written} emit={desk.emit} open={open} onClose={() => setLayer(null)} />}
            {layer === "run" && <FocusRun cards={inScope} lanes={RUN_LANES} written={desk.written} emit={desk.emit} limit={runLimit} open={open} covered={!!card} onClose={() => setLayer(null)} />}
          </Suspense>
          {added && !busy && !card && <Added key={added.id} title={added.title} onOpen={() => open(realId(added.id))} onHide={hideAdded} />}
          {card && (
            <CardMenu key={card.id} urgencyLevel={urgency(card, new Date(), desk.written)} lanes={TEAM_LANES} c={card} color={projectColor(card.project)} emit={desk.emit} onClose={() => setOpenId(null)} onChanged={() => void desk.reload()} />
          )}
        </div>
      </SharingContext>
    </HostProvider>
  );
}
