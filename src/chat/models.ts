import { useState } from "react";

export const ASTRA = "gpt-6.3-astra";
export const models = [
  { id: ASTRA, name: "GPT-6.3 Astra", provider: "OpenAI", driver: "codex" },
  { id: "sonnet", name: "Claude Sonnet", provider: "Anthropic", driver: "engine" },
  { id: "opus", name: "Claude Opus", provider: "Anthropic", driver: "engine" },
  { id: "haiku", name: "Claude Haiku", provider: "Anthropic", driver: "engine" },
];

export function modelName(id: string) {
  if (!id) return "Claude Code default";
  return models.find((m) => m.id === id)?.name ?? "Unknown model";
}

function threads(text: string, word: string) {
  let next = 0;
  for (const letter of text) if (letter === word[next]) next++;
  return next === word.length;
}

export function searchModels(catalog: typeof models, query: string, stars: ReadonlySet<string>) {
  const words = query.normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean);
  const rank = ({ name, driver, provider, id }: (typeof models)[number]) => {
    const title = name.toLowerCase();
    const text = `${title} ${provider} ${id} ${driver === "codex" ? driver : ""}`.toLowerCase();
    if (words.length && words.join(" ") === title) return 0;
    if (words.every((word) => title.includes(word))) return 1;
    if (words.every((word) => text.includes(word))) return 2;
    return words.every((word) => text.includes(word) || (word.length >= 3 && threads(title, word))) ? 3 : null;
  };
  return catalog
    .flatMap((model) => {
      const place = rank(model);
      return place === null ? [] : [{ model, place, star: stars.has(model.id) ? 0 : 1 }];
    })
    .sort((a, b) => a.place - b.place || a.star - b.star)
    .map((m) => m.model);
}

const read = (kind: "model" | "effort" | "backup", thread: string) => localStorage.getItem(`route.${kind}.${thread}`) || "";

export const backupModel = (thread: string) => read("backup", thread);
export const route = (thread: string) => ({ model: read("model", thread), effort: read("effort", thread) });

export function saveBackup(thread: string, model: string) {
  if (model) localStorage.setItem("route.backup." + thread, model);
  else localStorage.removeItem("route.backup." + thread);
  localStorage.removeItem("route.last." + thread);
}

export function useRoute(thread: string) {
  const [choice, setChoice] = useState(() => route(thread));
  const change = (field: "model" | "effort", value: string) => {
    if (choice[field] === value) return;
    if (field === "model") saveBackup(thread, "");
    localStorage.setItem(`route.${field}.${thread}`, value);
    setChoice(route(thread));
  };
  return [choice, change] as const;
}
