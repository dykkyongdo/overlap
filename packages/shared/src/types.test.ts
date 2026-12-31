import { expect, test } from "vitest";
import core from "../db/migrations/20261109000000_slice1_core.sql?raw";
import dayAfter from "../db/migrations/20261112000000_day_after_answers.sql?raw";
import signUp from "../db/migrations/20261201000000_sign_up.sql?raw";
import intros from "../db/migrations/20261201000001_intros.sql?raw";
import sources from "../db/migrations/20261202000002_sources.sql?raw";
import sourceKind from "../db/migrations/20261203000001_source_kind.sql?raw";
import series from "../db/migrations/20261210000000_series.sql?raw";
import greeter from "../db/migrations/20261218000000_greeter_still_in.sql?raw";
import capacity from "../db/migrations/20261223000000_capacity.sql?raw";
import memberPlans from "../db/migrations/20261230000000_member_plans.sql?raw";
import {
  FEEDBACKS,
  FITS,
  GREETER_ANSWERS,
  INTRO_STATUSES,
  MESSAGE_STATUSES,
  OPEN_PASS_STATUSES,
  PASS_STATUSES,
  PERSON_STATUSES,
  PLAN_STATUSES,
  REQUEST_STATUSES,
  SERIES_STATUSES,
  SOURCE_KINDS,
  SOURCE_STATUSES,
} from "./types.ts";

// Each status union in types.ts must match a check constraint in the migration, so the database
// and the code can't drift apart.
// A later migration replaces a check, so all of them are searched.
// Only what `up` leaves behind: a `down` section holds the list it goes back to.
const up = (file: string) => file.split("-- migrate:down")[0] ?? "";
const sql =
  up(core) +
  up(dayAfter) +
  up(signUp) +
  up(intros) +
  up(sources) +
  up(sourceKind) +
  up(series) +
  up(greeter) +
  up(capacity) +
  up(memberPlans);
const checkList = (values: readonly string[]) => `in (${values.map((v) => `'${v}'`).join(", ")})`;

test.each([
  ["people.status", PERSON_STATUSES],
  ["plans.status", PLAN_STATUSES],
  ["passes.status", PASS_STATUSES],
  ["passes.fit", FITS],
  ["passes.greeter", GREETER_ANSWERS],
  ["passes.feedback", FEEDBACKS],
  ["requests.status", REQUEST_STATUSES],
  ["messages.status", MESSAGE_STATUSES],
  ["intros.status", INTRO_STATUSES],
  ["sources.kind", SOURCE_KINDS],
  ["sources.status", SOURCE_STATUSES],
  ["series.status", SERIES_STATUSES],
  // The partial unique index behind "one open pass per plan".
  ["passes_one_open_per_plan", OPEN_PASS_STATUSES],
])("%s matches the migration", (_name, values) => {
  expect(sql).toContain(checkList(values));
});
