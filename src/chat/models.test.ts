import { describe, expect, it } from "vitest";
import { models, searchModels } from "./models";

const search = (query: string) => searchModels(models, query, new Set(["opus"])).map((model) => model.id);

describe("model catalog search", () => {
  it("combines provider and version or partial name", () => {
    expect(search("openai 6.3")).toEqual(["gpt-6.3-astra"]);
    expect(search("anthropic son")).toEqual(["sonnet"]);
    expect(search("anthropic astra")).toEqual([]);
    expect(search("codex")).toEqual(["gpt-6.3-astra"]);
    expect(search("snnt")).toEqual(["sonnet"]);
  });
  it("prefers favorites while preserving exact matches", () => {
    expect(search("claude")[0]).toBe("opus");
    expect(search("Claude Sonnet")[0]).toBe("sonnet");
    expect(search("")).toEqual(["opus", "gpt-6.3-astra", "sonnet", "haiku"]);
  });
});
