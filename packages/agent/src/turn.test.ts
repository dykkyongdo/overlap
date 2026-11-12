import { copy, type PersonStatus } from "@overlap/shared";
import { expect, test, vi } from "vitest";
import type { OpenQuestion } from "./db.ts";
import { runTurn } from "./turn.ts";

function deps(
  status: PersonStatus | undefined,
  open: OpenQuestion[] = [],
  work = { passIds: [] as string[], requestIds: [] as string[] },
  signalled = true,
) {
  const db = {
    personStatus: vi.fn(async () => status),
    openQuestions: vi.fn(async () => open),
    openWork: vi.fn(async () => work),
    setStopped: vi.fn(async () => {}),
    closeOpenWork: vi.fn(async () => {}),
    restart: vi.fn(async () => {}),
    saveReport: vi.fn(async () => {}),
    saveReply: vi.fn(async () => {}),
  };
  return {
    db,
    signal: vi.fn(async () => signalled),
    cancel: vi.fn(async () => {}),
  };
}

const plan = { title: "5k run", startsAt: new Date(0), timezone: "America/Vancouver" };
const offer: OpenQuestion = { passId: "a", kind: "offer", ...plan };

test("yes or no to the one open offer answers its workflow", async () => {
  const d = deps("active", [offer]);
  expect(await runTurn("p1", ["yep"], d)).toBe("answered");
  expect(d.signal).toHaveBeenCalledWith("pass-a", "answer", [true]);
  await runTurn("p1", ["nah"], d);
  expect(d.signal).toHaveBeenLastCalledWith("pass-a", "answer", [false]);
});

test("a yes with no open question, or two, signals nothing", async () => {
  for (const open of [[], [offer, { passId: "b", kind: "follow_up", ...plan } as const]]) {
    const d = deps("active", open);
    expect(await runTurn("p1", ["yes"], d)).toBe("for the model");
    expect(d.signal).not.toHaveBeenCalled();
  }
});

test("a signal to a finished workflow is too late, not an error", async () => {
  const d = deps("active", [offer], undefined, false);
  expect(await runTurn("p1", ["yes"], d)).toBe("too late");
});

test("stop anywhere in the turn stops them and cancels every open workflow", async () => {
  const d = deps("active", [offer], { passIds: ["a", "b"], requestIds: ["r"] });
  expect(await runTurn("p1", ["yes", "STOP"], d)).toBe("stopped");
  expect(d.signal).not.toHaveBeenCalled();
  expect(d.db.setStopped).toHaveBeenCalledWith("p1");
  expect(d.cancel.mock.calls).toEqual([["pass-a"], ["pass-b"], ["request-r"]]);
  expect(d.db.closeOpenWork).toHaveBeenCalledWith("p1");
});

test("start brings back only a stopped member, whose other texts never act", async () => {
  const stopped = deps("stopped", [offer]);
  expect(await runTurn("p1", ["yes"], stopped)).toBe("ignored: member stopped");
  expect(stopped.signal).not.toHaveBeenCalled();
  expect(await runTurn("p1", ["START"], stopped)).toBe("restarted");
  expect(stopped.db.restart).toHaveBeenCalledWith("p1");

  const active = deps("active");
  await runTurn("p1", ["start"], active);
  expect(active.db.restart).not.toHaveBeenCalled();
});

test("a text that isn't a quick reply does nothing", async () => {
  const d = deps("active", [offer]);
  expect(await runTurn("p1", ["maybe, who else is going?"], d)).toBe("for the model");
  expect(d.signal).not.toHaveBeenCalled();
  expect(d.db.setStopped).not.toHaveBeenCalled();
  expect(d.db.restart).not.toHaveBeenCalled();
});

test("felt unsafe: the fixed reply and a report, before anything else, without the model", async () => {
  const d = deps("active", [offer]);
  expect(await runTurn("p1", ["yes", "but he kept following me after"], d, ["SM1", "SM2"])).toBe(
    "felt unsafe",
  );
  expect(d.db.saveReport).toHaveBeenCalledWith({ personId: "p1", kind: "felt_unsafe", sid: "SM2" });
  expect(d.db.saveReply).toHaveBeenCalledWith({
    personId: "p1",
    body: copy.feltUnsafe(),
    kind: "reply",
    key: "unsafe:SM2",
  });
  expect(d.signal).not.toHaveBeenCalled();
});

test("felt unsafe and STOP: the reply first, then the stop", async () => {
  const d = deps("active", [], { passIds: ["a"], requestIds: [] });
  expect(await runTurn("p1", ["I feel unsafe", "STOP"], d, ["SM1", "SM2"])).toBe("stopped");
  expect(d.db.saveReply).toHaveBeenCalled();
  expect(d.db.setStopped).toHaveBeenCalledWith("p1");
});

test("felt unsafe from a stopped member: a report for a person, no text", async () => {
  const d = deps("stopped");
  expect(await runTurn("p1", ["someone grabbed me"], d, ["SM1"])).toBe("felt unsafe");
  expect(d.db.saveReport).toHaveBeenCalled();
  expect(d.db.saveReply).not.toHaveBeenCalled();
});

test("what the fast path doesn't settle goes to the model, once", async () => {
  const d = deps("active");
  const model = vi.fn(async () => "end_turn [search_plans, reply]");
  expect(await runTurn("p1", ["anyone for a run thu?"], { ...d, model })).toBe(
    "model: end_turn [search_plans, reply]",
  );
  expect(model).toHaveBeenCalledTimes(1);

  // The fast path never asks the model.
  const answered = deps("active", [offer]);
  const unused = vi.fn(async () => "");
  expect(await runTurn("p1", ["yep"], { ...answered, model: unused })).toBe("answered");
  expect(await runTurn("p1", ["STOP"], { ...answered, model: unused })).toBe("stopped");
  expect(unused).not.toHaveBeenCalled();
});
