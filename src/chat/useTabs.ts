import { useCallback, useEffect, useState } from "react";
import * as api from "../core/backend";
import type { TaskChat } from "../core/bus";

export type Thread = Awaited<ReturnType<typeof api.chatThreads>>[number];
export type Tab = Thread & { initial?: string; taskScope?: string; refresh?: number; busy?: boolean; unsaved?: boolean };
export type PatchTab = (id: string, changes: Partial<Tab>) => void;

const CURRENT_KEY = "assistant.current";
const MAIN: Tab = { id: "main", title: "New chat", ts: "" };

export function useTabs() {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [current, setCurrent] = useState("");
  const [history, setHistory] = useState<Thread[]>([]);
  const [error, setError] = useState("");

  const select = useCallback((tab: Tab, changes: Partial<Tab> = {}) => {
    setTabs((all) => (all.some((t) => t.id === tab.id) ? all.map((t) => (t.id === tab.id ? { ...t, ...changes } : t)) : [...all, { ...tab, ...changes }]));
    setCurrent(tab.id);
  }, []);
  const newChat = useCallback((initial = "") => select({ id: crypto.randomUUID(), title: "New chat", ts: "", initial }), [select]);
  const openTask = useCallback(({ id, title, scope }: TaskChat) => select({ id: "task-" + id, title, ts: "" }, { title, taskScope: scope }), [select]);
  const patch: PatchTab = useCallback((id, changes) => setTabs((all) => all.map((t) => (t.id === id ? { ...t, ...changes } : t))), []);

  const close = (id: string) => {
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (id !== current) return;
    if (remaining.length) setCurrent(remaining[remaining.length - 1].id);
    else newChat();
  };
  const refreshHistory = () => void api.chatThreads().then(setHistory, (e) => setError(String(e)));

  useEffect(() => {
    let cancelled = false;
    void api.chatThreads().then(
      (rows) => {
        if (cancelled) return;
        setHistory(rows);
        const previous = rows.find((t) => t.id === localStorage.getItem(CURRENT_KEY)) ?? rows[0] ?? MAIN;
        setTabs((all) => (all.length ? all : [previous, ...rows.filter((t) => t.id !== previous.id).slice(0, 2)]));
        setCurrent((id) => id || previous.id);
      },
      (e) => {
        if (cancelled) return;
        setError(String(e));
        newChat();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [newChat]);

  const remember = useCallback(() => {
    if (current) localStorage.setItem(CURRENT_KEY, current);
  }, [current]);

  return { tabs, current, history, error, select, newChat, openTask, patch, close, refreshHistory, remember };
}
