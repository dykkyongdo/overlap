import { expect, test } from "vitest";
import { MAX_PASSES_PER_WEEK } from "./index.ts";

test("resolves @overlap/shared through the workspace", () => {
  expect(MAX_PASSES_PER_WEEK).toBe(2);
});
