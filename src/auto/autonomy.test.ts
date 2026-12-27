import { describe, expect, it } from "vitest";
import { estimateAutonomy, formatMinutes, isCustomJob, parseCustomSpec } from "./autonomy";
import { WORK, outlook, promise, reportParts, reportsOf, workOf } from "./plan";
import type { Job, Overview } from "../core/backend";
import type { CardView } from "../core/model";

function makeCard(over: Partial<CardView> = {}): CardView {
  return {
    id: "c1",
    lane: "now",
    type: "task",
    title: "Deliver the plants",
    tags: [],
    answers: [],
    attachments: [],
    done: false,
    doneAt: null,
    answer: null,
    notes: [],
    editedByMe: false,
    send: { kind: "none" },
    proposed: false,
    since: "2037-12-18T08:00:00Z",
    ...over,
  };
}

function makeJob(over: Partial<Job> = {}): Job {
  return {
    id: "sweep",
    title: "Assistant sweep (AI)",
    kind: "recurring",
    everyMin: 120,
    at: null,
    enabled: false,
    lastRun: null,
    nextRun: "2037-12-18T11:00:00Z",
    state: "idle",
    lastResult: null,
    createdBy: "app",
    detail: null,
    runCount: 2,
    ...over,
  };
}

function makeOverview(over: Partial<Overview> = {}): Overview {
  return {
    summary: "ok",
    autonomous: false,
    autonomousUntil: null,
    session: { task: "", started: "", runs: 0, done: 0 },
    chatModel: "",
    automationEngine: {
        id: "engine",
        title: "Claude Code",
        state: "ok",
        summary: "Connected",
        checked: "2037-12-18T09:59:00Z",
        verified_through: null,
        missing: null,
        need: null,
        window_from: null,
        window_to: null,
      },
    ownerName: "",
    ownerVoice: "",
    chatGlossary: "",
    agent: { lastBeat: "2037-12-18T10:00:00Z", pid: 100, detail: "0.6.0" },
    sources: [
      {
        id: "mail",
        title: "Mail",
        state: "ok",
        summary: "Connected",
        checked: "2037-12-18T09:59:00Z",
        verified_through: null,
        missing: null,
        need: null,
        window_from: null,
        window_to: null,
      },
    ],
    jobs: [makeJob()],
    sweepCutoffs: [],
    leave: {
      onPower: true,
      sleepMinutes: 0,
      agentAlive: true,
      agentBeatSecondsAgo: 5,
      agentVersion: "0.6.0",
      lidNote: "Lid note",
    },
    version: "0.6.0",
    sweepsToday: 2,
    sweepEvery: 120,
    externalWrites: false,
    lastSweep: null,
    runs: [],
    ...over,
  };
}

describe("estimateAutonomy", () => {
  const now = new Date("2037-12-18T10:00:00Z");
  const first = (over: Partial<Overview>, cards: CardView[] = []) => estimateAutonomy(makeOverview(over), cards, now, now);

  it("finds nothing for you to do on a clear board with a healthy helper", () => {
    expect(first({})).toMatchObject({ sweepsRemaining: 6, firstIntervention: null });
  });

  it("names a card due in 20 minutes as the first thing that needs you", () => {
    const dueSoon = makeCard({ id: "soon", title: "Sign contract", due: "2037-12-18T10:20:00Z" });
    expect(first({}, [dueSoon]).firstIntervention).toMatchObject({ kind: "deadline", title: "Sign contract", minutesAway: 20 });
  });

  it("says when the next AI run frees up once all eight are used", () => {
    const { sweepsRemaining, firstIntervention } = first({
      sweepsToday: 8,
      runs: [{ job_id: "sweep-ai", started: "2037-12-17T20:00:00Z", ended: null, ok: true, summary: "AI sweep started" }],
    });
    expect([sweepsRemaining, firstIntervention?.kind, firstIntervention?.detail]).toEqual([0, "budget", "Next AI slot opens in 10 hours."]);
  });

  it("puts an offline helper before everything else", () => {
    const leave = { ...makeOverview().leave, agentAlive: false };
    expect(first({ leave }, [makeCard({ priority: "Red flag" })]).firstIntervention?.kind).toBe("helper");
  });
});

describe("a session", () => {
  const now = new Date(2037, 11, 18, 10);

  it("runs as often as asked, as time allows and as the daily limit allows", () => {
    expect(outlook({ hours: 8, every: 120, runs: 3 }, 8, now)).toEqual({ runs: 3, lastAt: new Date(2037, 11, 18, 14, 20), limit: "asked" });
    expect(outlook({ hours: 2, every: 60, runs: 8 }, 8, now)).toMatchObject({ runs: 2, limit: "time" });
    expect(outlook({ hours: 24, every: 30, runs: 24 }, 5, now)).toMatchObject({ runs: 5, limit: "allowance" });
    expect(outlook({ hours: 72, every: 240, runs: 24 }, 0, now)).toMatchObject({ runs: 16, limit: "allowance" });
  });

  it("says in one sentence what will happen", () => {
    expect(promise({ hours: 8, every: 120, runs: 3 }, 8, now)).toBe("It runs now, then every 2 hours, up to 3 times in all. The last run is about 14:20.");
    expect(promise({ hours: 2, every: 60, runs: 1 }, 8, now)).toBe("It runs once, now.");
    expect(promise({ hours: 2, every: 60, runs: 4 }, 8, now)).toContain("Only 2 fit in 2 hours.");
    expect(promise({ hours: 8, every: 60, runs: 4 }, 0, now)).toContain("No AI run is left today");
  });

  it("shows the first line of a report and folds the rest, without its marks", () => {
    expect(reportParts("Task finished. **Two** notes answered.\n\n> Hi,\n- one")).toEqual({ lead: "Task finished. Two notes answered.", rest: "Hi,\n- one" });
    expect(reportParts("Read 3 messages")).toEqual({ lead: "Read 3 messages", rest: "" });
  });

  it("knows its own work by name and lists only this session's reports", () => {
    expect([workOf("").label, workOf(WORK[1].task).id, workOf("Count the invoices").label]).toEqual(["Keep the board up to date", "chase", "Count the invoices"]);
    const run = (job_id: string, started: string) => ({ job_id, started, ended: started, ok: true, summary: "x" });
    const overview = makeOverview({ session: { task: "", started: "2037-12-18T09:00:00Z", runs: 3, done: 1 }, runs: [run("sweep", "2037-12-18T09:00:05Z"), run("probes", "2037-12-18T09:05:00Z"), { ...run("sweep", "2037-12-18T09:30:00Z"), summary: "Check now: read 2 messages" }, run("sweep", "2037-12-17T09:00:00Z")] });
    expect(reportsOf(overview).map((r) => r.started)).toEqual(["2037-12-18T09:00:05Z"]);
  });
});

describe("custom schedule helpers", () => {
  it("identifies custom recurring jobs and parses valid specs", () => {
    const custom = makeJob({ id: "custom-1", createdBy: "me", detail: JSON.stringify({ mode: "prompt", body: "Check mail" }) });
    const builtin = makeJob({ id: "probes", createdBy: "app" });
    expect(isCustomJob(custom)).toBe(true);
    expect(isCustomJob(builtin)).toBe(false);
    expect(parseCustomSpec(custom.detail)).toEqual({ mode: "prompt", body: "Check mail" });
    expect(parseCustomSpec("not json")).toBeNull();
    expect(parseCustomSpec(JSON.stringify({ mode: "shell", body: "rm" }))).toBeNull();
    expect(formatMinutes(20)).toBe("20 min");
    expect(formatMinutes(150)).toBe("2h 30m");
  });
});
