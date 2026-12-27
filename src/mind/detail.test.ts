import { describe, expect, it } from "vitest";
import { detailAt } from "./detail";
import { HEAD, TASK_H } from "./layout";

const scales = Array.from({ length: 220 }, (_, i) => 0.1 + i * 0.01);

describe("detailAt", () => {
  it("never draws a full map's titles, names or small print below reading size", () => {
    for (const scale of scales) {
      const { level, title, name, small } = detailAt(scale);
      expect(level).toBe(scale >= 0.6 ? "full" : "headline");
      if (level === "full") for (const size of [title, name, small]) expect(size * scale).toBeGreaterThan(11.9);
    }
  });

  it("keeps the title and the project name inside their blocks at every zoom", () => {
    for (const scale of scales) {
      const { title, name, nameLines } = detailAt(scale);
      expect(title * 1.3).toBeLessThanOrEqual(TASK_H + 1);
      expect(name * 1.12 * nameLines).toBeLessThanOrEqual(HEAD.h);
    }
  });
});
