import { useCallback, useMemo, useState } from "react";
import { type CardView, type Focus, byPriority, counters, matchesFocus } from "./model";
import { useMinute } from "./useMinute";

export function useFilter(cards: CardView[], written: Date) {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState<Focus | null>(null);
  const [showDone, setShowDone] = useState(false);
  const minute = useMinute();

  const derived = useMemo(() => {
    const now = new Date(minute * 60000);
    const projects = [...new Set(cards.map((c) => c.project).filter((p): p is string => !!p))];
    const active = selected.filter((p) => projects.includes(p));
    const words = query.trim().toLowerCase();
    const searched = cards.filter((c) => !words || `${c.title} ${c.body ?? ""} ${c.draft?.text ?? ""}`.toLowerCase().includes(words));
    const scoped = searched.filter((c) => !active.length || (!!c.project && active.includes(c.project)));
    const focused = (c: CardView) => !focus || matchesFocus(c, focus, now, written);
    const open = new Map<string, number>();
    for (const c of searched) if (!c.done && c.project && focused(c)) open.set(c.project, (open.get(c.project) ?? 0) + 1);
    return {
      projects,
      active,
      openIn: (project: string) => open.get(project) ?? 0,
      openTotal: searched.filter((c) => !c.done && focused(c)).length,
      shown: scoped.filter((c) => (showDone || !c.done) && focused(c)).sort(byPriority(written)),
      counts: counters(scoped, now, written),
      doneCount: scoped.filter((c) => c.done).length,
    };
  }, [cards, selected, query, focus, showDone, written, minute]);

  const clearProjects = useCallback(() => setSelected([]), []);
  const toggleProject = (p: string) => setSelected((old) => (old.includes(p) ? old.filter((x) => x !== p) : [...old, p]));
  return { ...derived, query, setQuery, focus, setFocus, showDone, setShowDone, toggleProject, clearProjects };
}

export type Filter = ReturnType<typeof useFilter>;
