import type { Job, Overview, Source } from "../core/backend";
import { cardDate, counters, dayStart, type CardView, type Focus, matchesFocus, plural } from "../core/model";

export const SWEEP_CAP = 8;

type InterventionKind = "helper" | "source" | "budget" | "overdue" | "red_flag" | "deadline" | "decision" | "draft";

export interface CustomSpec {
  mode: "prompt" | "notify";
  body: string;
}

interface DeadlineForecast {
  title: string;
  at: Date;
  minutesAway: number;
}

interface Intervention {
  kind: InterventionKind;
  title: string;
  detail: string;
  minutesAway: number | null;
}

export interface AutonomyEstimate {
  sweepsRemaining: number;
  firstIntervention: Intervention | null;
  flags: number;
  overdue: number;
  decisions: number;
  drafts: number;
}

export function isCustomJob(job: Job): boolean {
  return job.kind === "recurring" && job.createdBy !== "app";
}

export function parseCustomSpec(detail: string | null): CustomSpec | null {
  if (!detail) return null;
  try {
    const parsed = JSON.parse(detail) as Partial<CustomSpec>;
    if ((parsed.mode === "prompt" || parsed.mode === "notify") && typeof parsed.body === "string" && parsed.body.trim()) {
      return { mode: parsed.mode, body: parsed.body };
    }
  } catch {
    return null;
  }
  return null;
}

export function formatCadence(min: number | null): string {
  if (!min) return "";
  if (min === 10080) return "Weekly";
  if (min === 1440) return "Daily";
  if (min % 1440 === 0) return `Every ${min / 1440} days`;
  if (min === 60) return "Every hour";
  return min % 60 === 0 ? `Every ${min / 60} h` : `Every ${min} min`;
}

export function jobStatus({ id, kind, state, enabled }: Job, alive: boolean): string {
  if (state === "running") return enabled ? "Running" : "Finishing";
  if (state === "failed" && kind === "once") return "Failed";
  if (!enabled) return id === "sweep" ? "Off" : "Paused";
  if (!alive) return "Offline";
  return state === "idle" ? "Scheduled" : state[0].toUpperCase() + state.slice(1);
}

export function formatMinutes(mins: number): string {
  if (mins <= 0) return "now";
  if (mins < 60) return `${mins} min`;
  if (mins < 48 * 60) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem >= 15 ? `${h}h ${rem}m` : plural(h, "hour");
  }
  const days = Math.round(mins / 1440);
  return plural(days, "day");
}

function cardDeadline(card: CardView, now: Date, written: Date): DeadlineForecast | null {
  if (card.done) return null;
  if (card.due && card.due.includes("T")) {
    const at = new Date(card.due);
    if (!Number.isNaN(at.getTime())) {
      return {
        title: card.title,
        at,
        minutesAway: Math.round((at.getTime() - now.getTime()) / 60000),
      };
    }
  }
  const day = cardDate(card, written);
  if (!day) return null;
  const todayStart = dayStart(now).getTime();
  const isToday = day.getTime() === todayStart;
  const at = isToday
    ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 18, 0)
    : new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0);
  return {
    title: card.title,
    at,
    minutesAway: Math.round((at.getTime() - now.getTime()) / 60000),
  };
}

function computeNextUsableSweep(overview: Overview, now: Date, sweepsRemaining: number): Date | null {
  if (!overview.leave.agentAlive) return null;
  const sweep = overview.jobs.find((j) => j.id === "sweep");
  if (sweepsRemaining <= 0) {
    const cutoff = now.getTime() - 24 * 3600_000;
    const aiRuns = overview.runs
      .filter((r) => r.job_id === "sweep-ai")
      .map((r) => Date.parse(r.started))
      .filter((t) => !Number.isNaN(t) && t >= cutoff)
      .sort((a, b) => a - b);
    if (aiRuns.length > 0) {
      return new Date(aiRuns[0] + 24 * 3600_000);
    }
    return null;
  }
  if (sweep?.nextRun) {
    const next = new Date(sweep.nextRun);
    if (!Number.isNaN(next.getTime()) && next.getTime() > now.getTime()) {
      return next;
    }
  }
  return now;
}

export function estimateAutonomy(overview: Overview, cards: CardView[], now = new Date(), written = now): AutonomyEstimate {
  const counts = counters(cards, now, written);
  const openCards = cards.filter((c) => !c.done);
  const focused = (focus: Focus) => openCards.filter((c) => matchesFocus(c, focus, now, written));
  const flags = openCards.filter((c) => c.priority === "Red flag");
  const overdueCards = focused("overdue");
  const decisionCards = focused("decision");
  const draftCards = focused("draft");

  const badSources = overview.sources.filter((s) => s.state === "bad");
  const warnSources = overview.sources.filter((s) => s.state === "warn");
  const sweepsRemaining = Math.max(0, SWEEP_CAP - overview.sweepsToday);
  const helperAlive = overview.leave.agentAlive;
  const nextUsableSweepAt = computeNextUsableSweep(overview, now, sweepsRemaining);

  const deadlines = openCards
    .map((c) => cardDeadline(c, now, written))
    .filter((d): d is DeadlineForecast => d !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const earliestUpcoming = deadlines.find((d) => d.minutesAway >= 0) ?? null;

  const firstIntervention = nextIntervention();

  function nextIntervention(): Intervention | null {
    const atOnce = (kind: InterventionKind, title: string, detail: string): Intervention => ({ kind, title, detail, minutesAway: 0 });
    const deadline = (within: number, lead: string): Intervention | null =>
      earliestUpcoming && earliestUpcoming.minutesAway <= within * 60
        ? { kind: "deadline", title: earliestUpcoming.title, detail: `${lead} in ${formatMinutes(earliestUpcoming.minutesAway)}.`, minutesAway: earliestUpcoming.minutesAway }
        : null;
    const source = (s: Source, state: string) => atOnce("source", `${s.title} ${state}`, s.need ?? s.summary);

    if (!helperAlive) return atOnce("helper", "Background helper offline", "Quit and reopen the app so it can work.");
    if (badSources.length) return source(badSources[0], "is down");
    if (sweepsRemaining === 0) {
      const wait = nextUsableSweepAt && Math.max(1, Math.round((nextUsableSweepAt.getTime() - now.getTime()) / 60000));
      return atOnce("budget", "AI sweep allowance exhausted", wait ? `Next AI slot opens in ${formatMinutes(wait)}.` : "8 of 8 AI runs used in the last 24 hours.");
    }
    if (overdueCards.length) return atOnce("overdue", overdueCards[0].title, `${plural(overdueCards.length, "overdue item")} need attention now.`);
    if (flags.length) return atOnce("red_flag", flags[0].title, `${plural(flags.length, "red-flag item")} open on the board.`);
    const soon = deadline(8, "Due");
    if (soon) return soon;
    if (decisionCards.length) return atOnce("decision", decisionCards[0].title, `${plural(decisionCards.length, "decision waits", "decisions wait")} for your tap.`);
    if (draftCards.length) return atOnce("draft", draftCards[0].title, `${plural(draftCards.length, "draft is", "drafts are")} waiting for review.`);
    const later = deadline(72, "Next deadline");
    if (later) return later;
    return warnSources.length ? source(warnSources[0], "needs a look") : null;
  }

  return {
    sweepsRemaining,
    firstIntervention,
    flags: flags.length,
    overdue: counts.overdue,
    decisions: counts.decisions,
    drafts: counts.drafts,
  };
}
