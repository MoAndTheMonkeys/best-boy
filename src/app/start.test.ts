import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { Overview } from "../core/backend";
import Freshness from "./Freshness";
import Start from "./Start";

const source = (id: string, state: string) => ({ id, title: id, state, summary: "", checked: "", verified_through: null, missing: null, need: null, window_from: null, window_to: null });

function checkNow(engine: string, header = false) {
  const overview = { sources: [source("codex", "ok"), source("mail", "ok")], jobs: [], automationEngine: source("engine", engine) } as unknown as Overview;
  const screen = header
    ? createElement(Freshness, { overview, refresh: async () => {} })
    : createElement(Start, { overview, goSources: () => {}, check: () => {}, addTask: () => {} });
  const html = renderToStaticMarkup(screen);
  return html.match(/<button[^>]*>(?:(?!<\/button>).)*Check now/)?.[0] ?? "";
}

it("offers the first check only when Claude Code is signed in, whatever the chat uses", () => {
  for (const header of [false, true]) {
    expect(checkNow("bad", header)).toMatch(/ disabled=""/);
    expect(checkNow("ok", header)).toContain("Check now");
    expect(checkNow("ok", header)).not.toMatch(/ disabled=""/);
  }
});
