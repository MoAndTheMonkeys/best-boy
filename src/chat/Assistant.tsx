import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { History, LoaderCircle, MessageCircle, Plus, SlidersHorizontal, X } from "lucide-react";
import type { Overview } from "../core/backend";
import type { TaskChat } from "../core/bus";
import { IconButton } from "../core/ui";
import PanelPage from "./PanelPage";
import { useFloating } from "./useFloating";
import { type Tab, useTabs } from "./useTabs";
import "./panel.css";

const loadConversation = () => import("./Conversation");
const Conversation = lazy(loadConversation);
const AiSettings = lazy(() => import("./AiSettings"));
const PRELOAD_MS = 800;
const LOADING = <div className="as-loading" aria-busy="true" />;

export default function Assistant({ onCards, overview, refresh }: { onCards: () => void; overview: Overview | null; refresh: () => Promise<void> }) {
  const { tabs, current, history, error, select, newChat, openTask, patch, close, refreshHistory, remember } = useTabs();
  const { orb, box, orbMoved, dragOrb, dragBox, resizeBox } = useFloating();
  const [scope, setScope] = useState("");
  const [page, setPage] = useState<"history" | "settings" | null>(null);
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [unread, setUnread] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const busy = tabs.some((t) => t.busy);

  const show = useCallback(() => {
    setOpen(true);
    setOpened(true);
    setUnread(false);
    setPage(null);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void loadConversation().catch(() => undefined), PRELOAD_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (open && !panel.current?.contains(document.activeElement)) panel.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    remember();
    panel.current?.querySelector(".chat-tabs [aria-selected=true]")?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [open, remember]);

  useEffect(() => {
    const stop = new AbortController();
    const on = <T,>(name: string, run: (detail: T) => void) =>
      window.addEventListener(name, (e) => run((e as CustomEvent<T>).detail), { signal: stop.signal });
    on("desk-context", setScope);
    on<string>("desk-ask", (text) => {
      newChat(text);
      show();
    });
    on<TaskChat>("desk-task", (task) => {
      openTask(task);
      show();
    });
    return () => stop.abort();
  }, [show, newChat, openTask]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"][aria-modal="true"]:not(.run)')) return;
      const shortcut = e.metaKey && e.key.toLowerCase() === "k";
      const escape = e.key === "Escape" && open && !e.defaultPrevented;
      if ((!shortcut && !escape) || (escape && panel.current?.querySelector(".menu"))) return;
      e.preventDefault();
      if (open) setOpen(false);
      else show();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, show]);

  const pick = (tab: Tab) => {
    select(tab);
    setPage(null);
  };
  const start = () => {
    newChat();
    setPage(null);
  };

  return (
    <>
      {!open && (
        <button
          className="orb"
          data-companion
          style={{ left: orb.x, top: orb.y }}
          onPointerDown={dragOrb}
          onClick={() => orbMoved.current || show()}
          aria-label="Open the assistant"
          aria-description={busy ? "Working" : unread ? "New reply" : undefined}
          aria-busy={busy}
          title="Assistant (Cmd+K). Drag to move."
        >
          <MessageCircle size={21} aria-hidden />
          {unread && !busy && <span className="orb-dot" />}
        </button>
      )}
      <aside
        ref={panel}
        tabIndex={-1}
        hidden={!open}
        className={open ? "as-panel" : undefined}
        aria-label="Assistant"
        data-companion
        style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      >
        <header className="as-head" onPointerDown={(e) => (e.target as HTMLElement).closest("button") || dragBox(e)}>
          <h2>Assistant</h2>
          <IconButton
            icon={History}
            label="History"
            aria-pressed={page === "history"}
            onClick={() => {
              setPage(page === "history" ? null : "history");
              refreshHistory();
            }}
          />
          <IconButton icon={SlidersHorizontal} label="AI settings" aria-pressed={page === "settings"} onClick={() => setPage(page === "settings" ? null : "settings")} />
          <IconButton icon={X} label="Close the assistant" onClick={() => setOpen(false)} />
        </header>
        <div className="chat-tabbar">
          <div className="chat-tabs" role="tablist" aria-label="Conversations">
            {tabs.map((t) => (
              <div key={t.id} className="chat-tab">
                <button role="tab" aria-selected={current === t.id} title={t.title} onClick={() => pick(t)}>
                  {t.busy && <LoaderCircle size={12} className="spinner" role="img" aria-label="Working" />}
                  <span dir="auto">{t.title}</span>
                </button>
                {!t.busy && !t.unsaved && (
                  <button aria-label={`Close tab ${t.title}`} onClick={() => close(t.id)}>
                    <X size={12} aria-hidden />
                  </button>
                )}
              </div>
            ))}
          </div>
          <IconButton icon={Plus} label="New chat" onClick={start} />
        </div>
        {error && (
          <div role="alert" className="as-error">
            {error}
          </div>
        )}
        {page === "history" && (
          <PanelPage title="History" className="chat-history-list" close={() => setPage(null)}>
            {!history.length && <p>No saved conversations yet</p>}
            {history.map((t) => (
              <button key={t.id} className="history-row" onClick={() => pick(t)}>
                <strong dir="auto">{t.title}</strong>
                <small>{new Date(t.ts).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</small>
              </button>
            ))}
          </PanelPage>
        )}
        {page === "settings" && (
          <Suspense fallback={LOADING}>
            <AiSettings thread={current} refresh={refresh} close={() => setPage(null)} />
          </Suspense>
        )}
        {opened && (
          <Suspense fallback={LOADING}>
            {tabs.map((t) => (
              <Conversation
                key={t.id}
                defaultModel={overview?.chatModel ?? ""}
                tab={t}
                visible={open && !page && current === t.id}
                scope={scope}
                height={box.h}
                onCards={onCards}
                patch={patch}
                notify={() => setUnread(true)}
              />
            ))}
          </Suspense>
        )}
        <span className="as-resize" onPointerDown={resizeBox} aria-hidden="true" />
      </aside>
    </>
  );
}
