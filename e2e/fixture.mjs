import { readFileSync } from "node:fs";
import { join } from "node:path";

const DAY = 86400000;

export function fixtureBoard(root) {
  const board = JSON.parse(readFileSync(join(root, "fixtures/workspace/Best Boy/board.json"), "utf8"));
  const morning = new Date();
  morning.setHours(7, 30, 0, 0);
  const written = new Date(board.generatedAt);
  const shift = Math.round((new Date(morning).setHours(0, 0, 0, 0) - new Date(written).setHours(0, 0, 0, 0)) / DAY);
  board.generatedAt = morning.toISOString();
  for (const c of board.cards) {
    if (c.due) {
      const d = new Date(c.due);
      d.setDate(d.getDate() + shift);
      c.due = d.toISOString();
    }
  }
  return JSON.stringify(board);
}
