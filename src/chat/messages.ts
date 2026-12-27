import type { chatHistory } from "../core/backend";
import type { Draft } from "../core/model";
import type { EngineUpdate } from "./engine";

export interface Msg {
  role: "me" | "assistant" | "tool" | "error" | "draft";
  text: string;
  draft?: Draft;
}

type Row = Awaited<ReturnType<typeof chatHistory>>[number];
type ToolCall = Extract<EngineUpdate, { kind: "tool" }>;

const DRAFT_TOOL = "draft_save";
const WRITE_TOOLS = [DRAFT_TOOL, "card_propose", "card_note", "card_brief", "card_update"];

const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : value ? [String(value)] : []);

function parse<T>(text: string): Partial<T> {
  try {
    return JSON.parse(text) ?? {};
  } catch {
    return {};
  }
}

export function restoreMessage({ role, text }: Row): Msg {
  if (role !== "draft") return { role: role as Msg["role"], text };
  const draft = parse<Draft>(text);
  if (Array.isArray(draft.to) && Array.isArray(draft.cc) && typeof draft.text === "string") return { role: "draft", text: "", draft: draft as Draft };
  return { role: "error", text: "Could not restore this draft" };
}

export const writesToBoard = (tool: string) => WRITE_TOOLS.includes(tool);

export function requestedDraft({ name, input }: ToolCall): Draft | undefined {
  if (name !== DRAFT_TOOL) return;
  return {
    channel: input.channel === "message" ? "message" : "email",
    to: list(input.to),
    cc: Array.isArray(input.cc) ? list(input.cc) : [],
    subject: String(input.subject ?? ""),
    text: String(input.text ?? ""),
    author: "assistant",
  };
}
