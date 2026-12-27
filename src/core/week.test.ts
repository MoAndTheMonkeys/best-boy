import { expect, it } from "vitest";
import { weekendOf, workWeekStart } from "./week";

it("follows the country's own weekend", () => {
  expect([weekendOf("en-US"), workWeekStart(weekendOf("en-US"))]).toEqual([[6, 0], 1]);
  expect([weekendOf("ar-SA"), workWeekStart(weekendOf("ar-SA"))]).toEqual([[5, 6], 0]);
});
