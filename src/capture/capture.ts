import { type CardType, type CardView, type DeskEvent, DONE_LANE, type Lane, makeEvent } from "../core/model";

type Priority = NonNullable<CardView["priority"]>;

export interface Capture {
  title: string;
  project: string;
  lane: string;
  date: string;
  time: string;
  priority: Priority;
}

const LANE_TYPE: Record<string, CardType> = { calls: "call", answers: "decision", waiting: "waiting" };

export const captureLanes = (lanes: Lane[]) => lanes.filter((l) => l.id !== DONE_LANE && l.id !== "drafts");

const fold = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export function knownProject(name: string, projects: string[]): string | null {
  return projects.find((p) => fold(p) === fold(name)) ?? null;
}

export function suggestProjects(typed: string, projects: string[]): string[] {
  if (knownProject(typed, projects)) return projects;
  return projects.filter((p) => fold(p).includes(fold(typed)));
}

export function captureEvent(capture: Capture, projects: string[], id = `task-${crypto.randomUUID()}`): DeskEvent {
  const project = capture.project.trim();
  const due = capture.date && capture.time ? new Date(`${capture.date}T${capture.time}`).toISOString() : capture.date;
  return makeEvent(id, "propose", {
    id,
    lane: capture.lane,
    type: LANE_TYPE[capture.lane] ?? "task",
    title: capture.title.trim(),
    priority: capture.priority,
    ...(project && { project: knownProject(project, projects) ?? project }),
    ...(due && { due }),
  });
}
