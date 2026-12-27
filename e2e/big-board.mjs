import { appendFileSync, cpSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixtureBoard } from "./fixture.mjs";
import { root } from "./harness.mjs";

const TITLES = [
  "Move the compost bins", "Buy string for the bean poles", "Ask the school for a tap key", "Which colour for the shed door?", "Water the new hedge twice a week",
  "Find a home for the old greenhouse", "Print the map of the paths", "Count the tulip bulbs", "Fix the squeaky gate", "Lend the wheelbarrow to number 12",
  "Try the clay soil mix", "Pick a bench for the shady corner", "Label the herb trays", "Mend the pond net", "Write the watering rota",
];
const ARABIC = ["شراء بذور الريحان", "تنظيف خزان المطر", "هل يكفي السماد لهذا الشهر؟", "سقي أشجار الزيتون كل مساء"];
const NEXT = ["Measure the corner.", "Look in the shed first, and borrow one if it is not there.", "Wait for a dry morning.", "Ask at the seed swap."];
const BODY = ["It rained all week, so the ground is too soft for the barrow.", "Two of the trays are cracked."];
export const ARABIC_PROJECT = "حديقة الواحة";
export const BIGGEST = "The Long Border";
const PROJECTS = [["Rose Walk", 2], [BIGGEST, 15], ["Office", 3], ["Harbour Garden", 5], [ARABIC_PROJECT, 4], ["Mill Lane Orchard", 1], ["School Courtyard", 6], ["Riverside Walk", 2], ["Station Planters", 1], ["Winter Garden", 4]];
const PRIORITIES = ["Normal", "High", "Normal", "Medium", "Red flag", "Normal", "Medium"];
const TYPES = ["task", "task", "call", "waiting", "task", "draft", "task", "waiting"];

export function bigBoard() {
  const board = JSON.parse(fixtureBoard(root));
  const day = (shift) => new Date(Date.now() + shift * 86400000).toISOString().slice(0, 10);
  const cards = PROJECTS.flatMap(([project, count], p) =>
    Array.from({ length: count }, (_, i) => {
      const n = p * 3 + i;
      const arabic = project === ARABIC_PROJECT;
      const decision = project === BIGGEST && i === 3;
      const type = decision ? "decision" : TYPES[n % TYPES.length];
      return {
        id: `b-${p}-${i}`,
        lane: type === "waiting" ? "waiting" : "now",
        type,
        title: arabic ? ARABIC[i] : TITLES[(project === BIGGEST ? i : n) % TITLES.length],
        project,
        ...(n % 3 ? { next: NEXT[n % NEXT.length] } : { body: BODY[n % BODY.length] }),
        ...(n % 4 === 3 ? {} : { due: day((n % 9) - 2) }),
        ...(decision ? { answers: ["Green", "Blue", "Leave it"] } : {}),
        ...(type === "draft" ? { draft: { channel: "email", to: ["client@example.com"], cc: [], subject: "Update", text: "Hello", author: "assistant" } } : {}),
        thread: Array.from({ length: n % 4 }, (_, t) => ({ id: `t${t}`, at: "2027-02-19 11:35", from: "Nora", to: "You", channel: "email", text: "A made-up entry." })),
      };
    }),
  );
  return { ...board, cards };
}

export function fillBig(desk) {
  cpSync(join(root, "fixtures/workspace"), desk, { recursive: true });
  const folder = join(desk, "Best Boy");
  const board = bigBoard();
  writeFileSync(join(folder, "board.json"), JSON.stringify(board));
  const ts = new Date().toISOString();
  const lines = board.cards.map((card, i) => JSON.stringify({ ts, card: card.id, action: "priority", value: PRIORITIES[i % PRIORITIES.length], by: "me" }));
  appendFileSync(join(folder, "events-mac00000001.jsonl"), `${lines.join("\n")}\n`);
}
