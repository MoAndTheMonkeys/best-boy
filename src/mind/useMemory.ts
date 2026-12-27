import { useCallback, useState } from "react";
import type { Pins } from "./layout";
import type { Grouping } from "./nodes";

interface Sheet {
  pins: Pins;
  folded: string[];
}

interface Memory {
  grouping: Grouping;
  sheets: Partial<Record<Grouping, Sheet>>;
}

const KEY = "mind-map";
const BLANK: Sheet = { pins: {}, folded: [] };
const FRESH: Memory = { grouping: "project", sheets: {} };

function recall(): Memory {
  try {
    return { ...FRESH, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Memory>) };
  } catch {
    return FRESH;
  }
}

export function useMemory() {
  const [memory, setMemory] = useState(recall);
  const change = useCallback((next: (old: Memory) => Memory) => {
    setMemory((old) => {
      const made = next(old);
      localStorage.setItem(KEY, JSON.stringify(made));
      return made;
    });
  }, []);
  const setGrouping = useCallback((grouping: Grouping) => change((old) => ({ ...old, grouping })), [change]);
  const setSheet = useCallback(
    (next: (old: Sheet) => Sheet) => change((old) => ({ ...old, sheets: { ...old.sheets, [old.grouping]: next(old.sheets[old.grouping] ?? BLANK) } })),
    [change],
  );
  return { grouping: memory.grouping, sheet: memory.sheets[memory.grouping] ?? BLANK, setGrouping, setSheet };
}
