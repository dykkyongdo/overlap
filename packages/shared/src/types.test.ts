import { expect, test } from "vitest";
import sql from "../db/migrations/20261109000000_slice1_core.sql?raw";
import {
  FEEDBACKS,
  FITS,
  MESSAGE_STATUSES,
  PASS_STATUSES,
  PERSON_STATUSES,
  PLAN_STATUSES,
  REQUEST_STATUSES,
} from "./types.ts";

// Each status union in types.ts must match a check constraint in the migration, so the database
// and the code can't drift apart.
const checkList = (values: readonly string[]) => `in (${values.map((v) => `'${v}'`).join(", ")})`;

test.each([
  ["people.status", PERSON_STATUSES],
  ["plans.status", PLAN_STATUSES],
  ["passes.status", PASS_STATUSES],
  ["passes.fit", FITS],
  ["passes.feedback", FEEDBACKS],
  ["requests.status", REQUEST_STATUSES],
  ["messages.status", MESSAGE_STATUSES],
])("%s matches the migration", (_name, values) => {
  expect(sql).toContain(checkList(values));
});
