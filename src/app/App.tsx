import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import "../core/base.css";
import "./shell.css";
import { sweepNow } from "../core/backend";
import { setDeskContext } from "../core/bus";
import { projectColor } from "../core/colors";
import { HostProvider } from "../core/host";
import { type CardView, taskContext, urgency } from "../core/model";
import { useDesk } from "../core/useDesk";
import { useFilter } from "../core/useFilter";
import { Loading } from "../core/ui";
import { useUpdate } from "../core/useUpdate";
import Assistant from "../chat/Assistant";
import BoardPage from "../home/BoardPage";
import CardMenu from "../home/CardMenu";
import Added from "../capture/Added";
import QuickCapture from "../capture/QuickCapture";
import { keyOf } from "../run/keys";
import { ShareContext } from "../share/Sharing";
import { useShareDesk } from "../share/useShareDesk";
import Boundary from "./Boundary";
import DeskHead from "./DeskHead";
import Freshness from "./Freshness";
import { appHost } from "./host";
import Setup from "./Setup";
import type { SourcesTab } from "../sources/ConnectionsPage";
import type { Layer, Show } from "./view";
import Start from "./Start";
import Sidebar, { type Page, PAGES } from "./Sidebar";

const MindPage = lazy(() => import("../mind/MindPage"));
const SlatePage = lazy(() => import("../slate/SlatePage"));
const TodoList = lazy(() => import("../run/TodoList"));
const FocusRun = lazy(() => import("../run/FocusRun"));
const DonePage = lazy(() => import("../done/DonePage"));
const ConnectionsPage = lazy(() => import("../sources/ConnectionsPage"));
const SharedPage = lazy(() => import("../share/SharedPage"));
const AutonomousPanel = lazy(() => import("../auto/AutonomousPanel"));

const PAGE_KEY = "page";
const DESK: Page[] = ["board", "mind", "slate"];

const storedPage = (): Page => PAGES.find((p) => p.id === localStorage.getItem(PAGE_KEY))?.id ?? "board";
const layered = () => !!document.querySelector('[role="dialog"]');
const inScope = (cards: CardView[], projects: string[]) => cards.filter((c) => !projects.length || (!!c.project && projects.includes(c.project)));
const typing = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest("input, textarea, select, [contenteditable]");

export default function App() {
  const desk = useDesk();
  const filter = useFilter(desk.cards, desk.written);
  const update = useUpdate();
  const team = useShareDesk();
  const [wanted, setPage] = useState<Page>(storedPage);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sourcesTab, setSourcesTab] = useState<SourcesTab>("list");
  const [autoPanel, setAutoPanel] = useState(false);
  const [layer, setLayer] = useState<Layer | null>(null);
  const [runLimit, setRunLimit] = useState<number>();
  const [added, setAdded] = useState<{ id: string; title: string } | null>(null);
  const { workspace, board, cards, written, overview, emit, reload, refreshOverview } = desk;

  const pages = useMemo(() => PAGES.filter((p) => p.id !== "shared" || team.desk), [team.desk]);
  const page = pages.some((p) => p.id === wanted) ? wanted : "board";
  const host = useMemo(() => appHost(workspace ?? ""), [workspace]);
  const { clearProjects } = filter;
  const go = useCallback(
    (next: Page) => {
      localStorage.setItem(PAGE_KEY, next);
      if (next === "slate") clearProjects();
      setOpenId(null);
      setPage(next);
    },
    [clearProjects],
  );

  const show: Show = useCallback((next, limit) => {
    setRunLimit(limit);
    setLayer((now) => (now === "todo" && next === "todo" ? null : next));
  }, []);
  const closeLayer = useCallback(() => setLayer(null), []);
  const hideAdded = useCallback(() => setAdded(null), []);

  const onDesk = DESK.includes(page);
  const openCard = cards.find((c) => c.id === openId) ?? null;
  const context = openCard ? taskContext(openCard) : onDesk ? filter.active.join(", ") : "";
  useEffect(() => {
    setDeskContext(context);
  }, [context]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = pages[Number(e.key) - 1];
      if (target && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && !layered()) {
        e.preventDefault();
        go(target.id);
      } else if (e.key === "/" && !typing(e.target) && !layered()) {
        e.preventDefault();
        document.querySelector<HTMLInputElement>(".desk-head input[type=search]")?.focus();
      } else if (board && keyOf(e) === "n" && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e.target) && !layered()) {
        e.preventDefault();
        setLayer("capture");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, board, pages]);

  if (workspace === undefined) return desk.error ? <div className="banner" role="alert">{desk.error}</div> : <Loading />;
  if (workspace === null) return <Setup onDone={desk.setWorkspace} />;

  const covered = !!openCard;
  const busy = layer === "capture" || layer === "run";
  const view = { desk, filter, open: setOpenId };
  return (
    <HostProvider value={host}>
    <ShareContext value={team.desk}>
    <div className="app">
      <Sidebar pages={pages} page={page} go={go} overview={overview} filter={filter} filtering={page === "board" || page === "mind"} update={update} onAutonomous={() => setAutoPanel((on) => !on)} inert={busy} />
      <main className="page" inert={busy}>
        {desk.error && (
          <div className="banner" role="alert">
            {desk.error}
          </div>
        )}
        {update.installError && (
          <div className="banner" role="alert">
            The update was not installed. {update.installError}
          </div>
        )}
        {onDesk && board && <DeskHead title={PAGES.find((p) => p.id === page)!.title} {...view} show={show} aside={overview && <Freshness overview={overview} refresh={refreshOverview} />} />}
        <Boundary key={page}>
          <Suspense fallback={<Loading />}>
            {onDesk && !desk.error && (!board || (page === "board" && !cards.length && !overview)) && <Loading />}
            {page === "board" && board && !cards.length && overview && (
              <Start overview={overview} goSources={(tab) => {
                setSourcesTab(tab);
                go("sources");
              }} check={() => void sweepNow().then(refreshOverview, desk.fail)} addTask={() => setLayer("capture")} />
            )}
            {page === "board" && board && cards.length > 0 && <BoardPage {...view} board={board} />}
            {page === "mind" && board && <MindPage {...view} board={board} />}
            {page === "slate" && board && <SlatePage {...view} board={board} />}
            {page === "done" && <DonePage cards={cards} written={written} />}
            {page === "sources" && <ConnectionsPage tab={sourcesTab} setTab={setSourcesTab} overview={overview} refresh={refreshOverview} update={update} team={team} />}
            {page === "shared" && <SharedPage cards={cards} open={setOpenId} />}
          </Suspense>
        </Boundary>
      </main>
      {layer === "capture" && board && (
        <QuickCapture
          lanes={board.lanes}
          projects={filter.projects}
          project={filter.active.length === 1 ? filter.active[0] : ""}
          emit={emit}
          onAdded={(card) => {
            setAdded(card);
            closeLayer();
          }}
          onClose={closeLayer}
        />
      )}
      <Suspense fallback={null}>
        {layer === "todo" && <TodoList cards={inScope(cards, filter.active)} scope={filter.active} written={written} emit={emit} open={setOpenId} onClose={closeLayer} />}
        {layer === "run" && board && <FocusRun cards={inScope(cards, filter.active)} lanes={board.lanes} written={written} emit={emit} limit={runLimit} open={setOpenId} covered={covered} onClose={closeLayer} />}
      </Suspense>
      {added && !busy && !covered && <Added key={added.id} title={added.title} onOpen={() => setOpenId(added.id)} onHide={hideAdded} />}
      {openCard && (
        <CardMenu
          key={openCard.id}
          urgencyLevel={urgency(openCard, new Date(), written)}
          lanes={board?.lanes ?? []}
          c={openCard}
          color={projectColor(openCard.project)}
          emit={emit}
          onClose={() => setOpenId(null)}
          onChanged={() => void reload()}
        />
      )}
      <Assistant overview={overview} refresh={refreshOverview} onCards={() => void reload()} />
      {autoPanel && overview && (
        <Suspense fallback={null}>
          <AutonomousPanel
            written={board ? written : undefined}
            overview={overview}
            cards={cards}
            refresh={refreshOverview}
            onClose={() => setAutoPanel(false)}
            goSources={() => {
              setAutoPanel(false);
              go("sources");
            }}
          />
        </Suspense>
      )}
    </div>
    </ShareContext>
    </HostProvider>
  );
}
