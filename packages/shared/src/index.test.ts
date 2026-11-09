import { expect, test } from "vitest";
import { MAX_PASSES_PER_WEEK } from "./index.ts";

test("the weekly pass limit is 2", () => {
  expect(MAX_PASSES_PER_WEEK).toBe(2);
});
