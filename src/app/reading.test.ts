import { expect, it } from "vitest";
import { readTime, sweepUnderway } from "./reading";

const now = new Date(2027, 2, 4, 9, 0);

it("reads the last confirmed time, with its day when that is not today", () => {
  expect(readTime([{ verified_through: "2027-03-04 08:15" }], now)).toBe("08:15");
  expect(readTime([{ verified_through: "2027-03-03 19:40" }], now)).toBe("3 Mar 19:40");
  expect(readTime([{ verified_through: null }, { verified_through: "2027-03-04 06:00" }], now)).toBe("06:00");
  expect(readTime([{ verified_through: null }], now)).toBeNull();
});

it("knows when a check is waiting or running", () => {
  const job = (state: string, enabled: boolean, nextRun: string | null) => sweepUnderway({ state, enabled, nextRun }, now);
  expect(job("idle", true, new Date(2027, 2, 4, 8, 59).toISOString())).toBe(true);
  expect(job("running", true, null)).toBe(true);
  expect(job("idle", true, new Date(2027, 2, 4, 10).toISOString())).toBe(false);
  expect(job("idle", false, new Date(2027, 2, 4, 8).toISOString())).toBe(false);
  expect(sweepUnderway(undefined, now)).toBe(false);
});
