import { describe, expect, it } from "vitest";
import { byPriority, dueTone, heatCaption, historyText, matchesFocus, monthWeeks, projectIdentity, weekHeat, weekPressure, addDays, cardDate, type CardView, type WeekCard, counters, flag, isRtl, makeEvent, urgency } from "./model";
import { parseStreamLine, toolLine } from "../chat/engine";

const card = (over: Partial<CardView>): CardView => ({
  id: "x",
  lane: "now",
  type: "task",
  title: "t",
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
  since: "2037-12-16T07:00:00Z",
  ...over,
});

it("reads Arabic as right to left", () => {
  expect(isRtl("مرحبا Sam")).toBe(true);
  expect(isRtl("Hello")).toBe(false);
});

it("counts what needs you: overdue, today, decisions, drafts, calls", () => {
  const now = new Date(2037, 11, 18, 9, 0);
  const cards = [
    card({ id: "a", tags: [{ text: "overdue", tone: "red" }] }),
    card({ id: "b", tags: [{ text: "today", tone: "red" }] }),
    card({ id: "c", type: "decision", answers: ["A", "B"] }),
    card({ id: "d", type: "draft", draft: { channel: "message", to: ["Sam"], cc: [], subject: "", text: "hi", author: "assistant" } }),
    card({ id: "e", type: "draft", send: { kind: "handed", at: "x", detail: "" } }),
    card({ id: "f", type: "call", done: true }),
  ];
  const n = counters(cards, now, now);
  expect([n.open, n.overdue, n.today, n.decisions, n.drafts, n.calls]).toEqual([5, 1, 1, 1, 1, 0]);
  expect(urgency(cards[0], now, now)).toBe("overdue");
  expect(urgency(cards[1], now, now)).toBe("today");
});

it("puts a done event's card snapshot beside its value", () => {
  const e = makeEvent(card({ id: "q", title: "Which stone?", project: "Harbour" }), "answer", "B");
  expect(e.value).toBe("B");
  expect(e.snapshot).toMatchObject({ title: "Which stone?", project: "Harbour" });
  expect(makeEvent("q", "note", "hi").snapshot).toBeUndefined();
});

it("flags where a draft stands", () => {
  expect(flag(card({ send: { kind: "handed", at: "t", detail: "" } }))?.text).toBe("Opened in mail");
});

describe("engine stream", () => {
  it("distinguishes requested models from a provider report", () => {
    expect(parseStreamLine('{"type":"thread.started"}')[0]).toMatchObject({requested:true});
    expect(parseStreamLine('{"type":"thread.started","model":"actual"}')[0]).toMatchObject({requested:false,model:"actual"});
    expect(parseStreamLine('{"type":"assistant","message":{"model":"reported","content":[]}}')[0]).toMatchObject({model:"reported"});
  });
  it("keeps Astra tool failures visible to workflows", () => {
    const item = { type: "mcp_tool_call", server: "bestboy", tool: "board_read", id: "q", status: "failed" };
    expect(parseStreamLine(JSON.stringify({type:"item.started",item}))[0]).toMatchObject({kind:"tool",name:"board_read"});
    expect(parseStreamLine(JSON.stringify({type:"item.completed",item}))[0]).toMatchObject({kind:"toolResult",id:"q",error:true});
  });
  it("names tool calls in plain words and keeps their input", () => {
    expect(toolLine("mcp__bestboy__mail_find", { query: "pond" }).detail).toBe("Searching your mail for pond");
    const line = JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "mcp__bestboy__draft_save", input: { to: "Sam", text: "hi" } }] } });
    const [u] = parseStreamLine(line);
    expect(u.kind === "tool" && u.name === "draft_save" && u.input.to === "Sam").toBe(true);
  });
});

describe("timeline dates", () => {
  const today = new Date(2037, 11, 18, 9, 0);
  const c = (tags: string[], due: string | null = null) => ({ due, tags: tags.map((text) => ({ text })) });
  it.each([
    [["tonight"], new Date(2037, 11, 18)],
    [["tomorrow"], new Date(2037, 11, 19)],
    [["Mon 21 Dec"], new Date(2037, 11, 21)],
    [["Sat 2 Jan"], new Date(2038, 0, 2)],
    [["parked since 16 Dec"], null],
    [["urgent"], null],
  ])("%j → %s", (tags, want) => {
    expect(cardDate(c(tags as string[]), today)).toEqual(want);
  });
  it("reads a bare due date as that local day and prefers it over tags", () => {
    expect(cardDate(c([], "2037-12-21"), today)).toEqual(new Date(2037, 11, 21));
    expect(cardDate(c(["today"], "2037-12-22T15:00:00"), today)).toEqual(new Date(2037, 11, 22));
    expect(cardDate(c(["tomorrow"], "2037-13-01"), today)).toEqual(new Date(2037, 11, 19));
  });
  it("steps calendar days across a daylight-saving change", () => {
    expect(addDays(new Date(2037, 2, 7), 2)).toEqual(new Date(2037, 2, 9));
    expect(addDays(new Date(2037, 11, 31), 1)).toEqual(new Date(2038, 0, 1));
  });
});

describe("board and detail consistency", () => {
  const now = new Date(2037, 11, 18, 9);

  it("uses red for overdue tags even when the source says amber", () => {
    const task = card({ tags: [{ text: "overdue", tone: "amber" }] });
    expect(flag(task, urgency(task, now, now))?.tone).toBe("red");
    expect(dueTone(urgency({ ...task, due: "2037-12-18" }, now, now))).toBe("today");
  });

  it("sorts red flags first, followed by priority and earliest deadline", () => {
    const cards = [
      card({ id: "later", due: "2037-12-19" }),
      card({ id: "high", priority: "High" }),
      card({ id: "first", priority: "Red flag" }),
      card({ id: "today", due: "2037-12-18" }),
    ];
    expect(cards.sort(byPriority(now)).map((c) => c.id)).toEqual(["first", "high", "today", "later"]);
    expect(counters(cards, now, now).nextDue).toBeNull();
  });

  it("counts the drafts still to send", () => {
    const draft = card({ type: "draft", draft: { channel: "email", to: [], cc: [], text: "Hello", subject: "", author: "me" } });
    const cards = [draft, card({ ...draft, done: true }), card({ ...draft, send: { kind: "handed", at: "t", detail: "" } })];
    expect(cards.filter((c) => matchesFocus(c, "draft", now, now))).toEqual([cards[0]]);
  });

  it("includes every day in full Sunday to Saturday weeks, including leap days", () => {
    const weeks = monthWeeks(new Date(2024, 1, 1));
    expect(weeks[0][0]).toEqual(new Date(2024, 0, 28));
    expect(weeks.flat().filter((day) => day.getMonth() === 1)).toHaveLength(29);
    expect(weeks[weeks.length - 1][6]).toEqual(new Date(2024, 2, 2));
    expect(monthWeeks(new Date(2037, 4, 1))).toHaveLength(6);
    expect([0, 1, 3, 4, 7, 8].map(weekHeat)).toEqual(["Clear", "Light", "Light", "Busy", "Busy", "Hot"]);
  });
});

describe("weekly heat", () => {
  const work = (over: Partial<WeekCard>): WeekCard => ({ type: "task", overdue: false, ...over });

  it("rates a week of plain tasks by their number", () => {
    const three = weekPressure([work({}), work({}), work({})]);
    const eight = weekPressure(Array.from({ length: 8 }, () => work({})));
    expect(three).toMatchObject({ tasks: 3, meetings: 0, minutes: 0, points: 3 });
    expect(weekHeat(three.points)).toBe("Light");
    expect(heatCaption(three)).toBe("3 tasks");
    expect(weekHeat(eight.points)).toBe("Hot");
  });

  it("weighs a meeting, its hour, an overdue item and a red flag above a plain task", () => {
    const meeting = weekPressure([work({ type: "call", due: "2037-12-18T15:00:00" })]);
    const flagged = weekPressure([work({ priority: "Red flag", overdue: true })]);
    expect(meeting).toMatchObject({ meetings: 1, minutes: 60, points: 3 });
    expect(heatCaption(meeting)).toBe("1 meeting · 60 min");
    expect(flagged).toMatchObject({ overdue: 1, flags: 1, points: 6 });
    expect(weekHeat(flagged.points)).toBe("Busy");
    expect(weekHeat(weekPressure([work({ priority: "Red flag", overdue: true }), work({ priority: "Red flag", overdue: true })]).points)).toBe("Hot");
    expect(heatCaption(flagged)).toBe("1 flag · 1 overdue");
  });
});

describe("done history copy", () => {
  it("drops a repeated title, and a duplicated sentence, and keeps every other word", () => {
    expect(historyText("Send the invoice…", "Send the invoice to Sam. Send the invoice to Sam. Source: the pond file. Then order pipes.")).toBe(
      "Send the invoice to Sam. Source: the pond file. Then order pipes.",
    );
    expect(historyText("Gate — Gate", "")).toBe("Gate");
    expect(historyText("Hello", "A different note")).toBe("Hello\nA different note");
  });
});

describe("project identity", () => {
  it("keeps one mark and hue for a project name", () => {
    expect(projectIdentity("Harbour")).toEqual(projectIdentity("harbour"));
    expect(projectIdentity("Harbour").mark).toBe("HA");
    expect(projectIdentity("موج").mark).toBe("مو");
    expect(projectIdentity("Harbour").hue).toBeGreaterThanOrEqual(0);
    expect(projectIdentity("Harbour").hue).toBeLessThan(8);
    expect(projectIdentity("Harbour").motif).toBeGreaterThanOrEqual(0);
    expect(projectIdentity("Harbour").motif).toBeLessThan(4);
  });
});
