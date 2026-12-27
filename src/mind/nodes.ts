import { type ProjectColor, projectColor } from "../core/colors";
import { type Board, type CardView, cardDate, clock, dayStart, laneOf, urgency } from "../core/model";
import { answersOf } from "../home/Answers";
import { ANSWERS_H, type Leaf, TASK_H } from "./layout";

export type Grouping = "project" | "lane" | "day";

export interface TaskSpec extends Leaf {
  card: CardView;
  color: ProjectColor;
  urgent: ReturnType<typeof urgency>;
  project: string;
  due: string;
  time: string;
}

export interface BranchSpec {
  id: string;
  title: string;
  color: ProjectColor;
  overdue: number;
  leaves: TaskSpec[];
}

function dueText(card: CardView, level: TaskSpec["urgent"], written: Date): string {
  const day = cardDate(card, written);
  if (!day) return "";
  if (level === "today") return "Today";
  return day.toLocaleDateString([], { day: "numeric", month: "short" });
}

function taskSpec(card: CardView, now: Date, written: Date, grouping: Grouping): TaskSpec {
  const urgent = urgency(card, now, written);
  return {
    id: card.id,
    card,
    urgent,
    color: projectColor(card.project),
    project: grouping === "project" ? "" : (card.project ?? ""),
    due: dueText(card, urgent, written),
    time: urgent === "today" && card.due?.includes("T") ? clock(new Date(card.due)).replace(/:00(?=\s?[ap]m)/i, "") : "",
    h: TASK_H + (answersOf(card).length ? ANSWERS_H : 0),
  };
}

const LANE_COLORS: ProjectColor[] = ["orange", "green", "blue", "purple", "yellow", "brown", "pink", "gray"];

interface Group {
  key: string;
  title: string;
  color: ProjectColor;
  order: number;
}

function grouper(grouping: Grouping, board: Board, now: Date, written: Date): (c: CardView) => Group {
  if (grouping === "project") {
    return (c) => (c.project ? { key: `project:${c.project}`, title: c.project, color: projectColor(c.project), order: 0 } : { key: "none", title: "No project", color: "gray", order: 1 });
  }
  if (grouping === "lane") {
    const at = new Map(board.lanes.map((lane, order) => [lane.id, { title: lane.title, order }]));
    return (c) => {
      const lane = at.get(laneOf(c)) ?? { title: laneOf(c), order: board.lanes.length };
      return { key: `lane:${laneOf(c)}`, ...lane, color: LANE_COLORS[lane.order % LANE_COLORS.length] };
    };
  }
  const today = dayStart(now);
  return (c) => {
    const day = cardDate(c, written);
    if (!day) return { key: "none", title: "No date", color: "gray", order: Infinity };
    const days = Math.round((day.getTime() - today.getTime()) / 86400000);
    if (days < 0) return c.done ? { key: "earlier", title: "Earlier", color: "green", order: -2 } : { key: "overdue", title: "Overdue", color: "red", order: -1 };
    if (days === 0) return { key: "today", title: "Today", color: "yellow", order: 0 };
    const title = days === 1 ? "Tomorrow" : day.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
    return { key: `day:${days}`, title, color: days < 7 ? "blue" : "purple", order: days };
  };
}

export function branchesOf(cards: CardView[], grouping: Grouping, board: Board, now: Date, written: Date): BranchSpec[] {
  const groups = new Map<string, Group & { cards: CardView[] }>();
  const groupOf = grouper(grouping, board, now, written);
  for (const card of cards) {
    const group = groupOf(card);
    const known = groups.get(group.key);
    if (known) known.cards.push(card);
    else groups.set(group.key, { ...group, cards: [card] });
  }
  return [...groups.values()]
    .sort((a, b) => (a.order === b.order ? a.title.localeCompare(b.title) : a.order - b.order))
    .map((group) => {
      const leaves = group.cards.map((card) => taskSpec(card, now, written, grouping));
      return { id: `branch:${group.key}`, title: group.title, color: group.color, overdue: leaves.filter((leaf) => leaf.urgent === "overdue").length, leaves };
    });
}
