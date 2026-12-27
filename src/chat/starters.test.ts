import { describe, expect, it } from "vitest";
import manual from "../../docs/MCP.md?raw";
import { STARTERS } from "./starters";
import { isWorkflow } from "./workflow";

const [, readTable, writeTable] = manual.split(/^### (?:Read|Write)$/m);
const toolsIn = (text: string) => [...text.split("\n## ")[0].matchAll(/^\| `(\w+)`/gm)].map((m) => m[1]);
const readTools = toolsIn(readTable);
const writeTools = toolsIn(writeTable);
const named = (prompt: string) => prompt.match(/\b[a-z]+_[a-z_]+\b/g)?.filter((word) => word !== "dedupe_key") ?? [];

describe.each(STARTERS.map(({ workflow }) => [workflow.name, workflow] as const))("%s", (_, workflow) => {
  it("is a valid workflow", () => expect(isWorkflow(workflow)).toBe(true));

  it("asks each step only for tools its role has", () => {
    for (const step of workflow.steps) {
      expect(step.delegate ? readTools : [...readTools, ...writeTools]).toEqual(expect.arrayContaining(named(step.prompt)));
    }
  });

  it("ends in the foreground with a card or a draft", () => {
    const last = workflow.steps[workflow.steps.length - 1];
    expect(last.delegate).toBe(false);
    expect(last.prompt).toMatch(/card_propose|draft_save/);
  });
});

it("gives every starter its own id and name", () => {
  expect(new Set(STARTERS.map((s) => s.workflow.id)).size).toBe(STARTERS.length);
  expect(new Set(STARTERS.map((s) => s.workflow.name)).size).toBe(STARTERS.length);
});
