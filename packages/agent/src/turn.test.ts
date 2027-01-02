import {
  copy,
  type IntroducedTo,
  type PersonStatus,
  type ReportKind,
  type ReportStep,
} from "@overlap/shared";
import { expect, test, vi } from "vitest";
import type { OpenIntro, OpenQuestion, OptionPass } from "./db.ts";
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
    openIntros: vi.fn(async (): Promise<OpenIntro[]> => []),
    saveIntroAnswer: vi.fn(async () => {}),
    introducedTo: vi.fn(async (): Promise<IntroducedTo[]> => []),
    resolveReport: vi.fn(async () => "blocked" as const),
    openWork: vi.fn(async () => work),
    setStopped: vi.fn(async () => {}),
    closeOpenWork: vi.fn(async () => {}),
    restart: vi.fn(async () => {}),
    saveReport: vi.fn(async () => {}),
    alertOwner: vi.fn(async () => true),
    saveReply: vi.fn(async () => {}),
    // No report conversation unless a test says so; db.test.ts runs the real one on Postgres.
    reportForText: vi.fn(async () => undefined),
    openReport: vi.fn(
      async (): Promise<{ id: string; kind: ReportKind; step: ReportStep } | undefined> =>
        undefined,
    ),
    startReport: vi.fn(async () => "r1"),
    moveReport: vi.fn(async () => {}),
    closeReports: vi.fn(async () => {}),
    confirmNumber: vi.fn(async () => true),
    optionList: vi.fn(async (): Promise<OptionPass[]> => []),
    expireOptions: vi.fn(async () => {}),
    greeterTaken: vi.fn(async () => false),
  };
  return {
    db,
    signal: vi.fn(async () => signalled),
    cancel: vi.fn(async () => {}),
  };
}

const plan = {
  planId: "pl1",
  title: "5k run",
  startsAt: new Date(0),
  timezone: "America/Vancouver",
};
const offer: OpenQuestion = { passId: "a", kind: "offer", ...plan };

test("a digit picks that option: yes to it, the rest cancelled and expired, no model", async () => {
  const d = deps("active");
  d.db.optionList.mockResolvedValue([
    { id: "o1", optionNo: 1, status: "sent" },
    { id: "o2", optionNo: 2, status: "sent" },
    { id: "o3", optionNo: 3, status: "sent" },
  ]);
  const model = vi.fn(async () => "done");
  expect(await runTurn("p1", ["2"], { ...d, model })).toBe("answered");
  expect(d.signal).toHaveBeenCalledWith("pass-o2", "answer", [true]);
  expect(d.cancel.mock.calls).toEqual([["pass-o1"], ["pass-o3"]]);
  expect(d.db.expireOptions).toHaveBeenCalledWith("p1", ["o1", "o3"]);
  expect(model).not.toHaveBeenCalled();
  // The others end before the yes, so a turn that fails at the signal finds the pick still open.
  expect(d.cancel.mock.invocationCallOrder[0]).toBeLessThan(
    d.signal.mock.invocationCallOrder[0] ?? 0,
  );
});

test("a digit for an option already picked isn't swallowed: the model reads it", async () => {
  const d = deps("active");
  d.db.optionList.mockResolvedValue([
    { id: "o1", optionNo: 1, status: "expired" },
    { id: "o2", optionNo: 2, status: "accepted" },
  ]);
  expect(await runTurn("p1", ["2"], d)).toBe("for the model");
  expect(d.signal).not.toHaveBeenCalled();
});

test("a digit goes to the model with no such open option, with other texts, or too late", async () => {
  const d = deps("active");
  d.db.optionList.mockResolvedValue([
    { id: "o1", optionNo: 1, status: "expired" },
    { id: "o2", optionNo: 2, status: "sent" },
  ]);
  for (const texts of [["1"], ["3"], ["2", "actually wait"], ["2pm?"]]) {
    expect(await runTurn("p1", texts, d)).toBe("for the model");
  }
  expect(d.signal).not.toHaveBeenCalled();
  const late = deps("active", [], undefined, false);
  late.db.optionList.mockResolvedValue([{ id: "o2", optionNo: 2, status: "sent" }]);
  expect(await runTurn("p1", ["2"], late)).toBe("for the model");
  expect(late.cancel).not.toHaveBeenCalled();
});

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

const intro: OpenIntro = { introId: "i1", side: "other", ...plan };

test("yes to the one open introduction: the workflow hears it, one fixed line, then it's closed", async () => {
  const d = deps("active");
  d.db.openIntros.mockResolvedValue([intro]);
  expect(await runTurn("p1", ["yes"], d)).toBe("answered");
  expect(d.signal).toHaveBeenCalledWith("intro-i1", "introAnswer", ["other", true]);
  expect(d.db.saveReply).toHaveBeenCalledWith({
    personId: "p1",
    body: copy.introYes(),
    kind: "reply",
    key: "intro:i1:other:yes",
  });
  expect(d.db.saveIntroAnswer).toHaveBeenCalledWith("i1", "other", true);
});

test("no to an introduction: the workflow answers it, so nothing is sent here", async () => {
  const d = deps("active");
  d.db.openIntros.mockResolvedValue([{ ...intro, side: "asker" }]);
  expect(await runTurn("p1", ["no"], d)).toBe("answered");
  expect(d.signal).toHaveBeenCalledWith("intro-i1", "introAnswer", ["asker", false]);
  expect(d.db.saveReply).not.toHaveBeenCalled();
  expect(d.db.saveIntroAnswer).toHaveBeenCalledWith("i1", "asker", false);
});

test("an introduction beside an open offer, or one that has ended, isn't answered by a bare yes", async () => {
  const both = deps("active", [offer]);
  both.db.openIntros.mockResolvedValue([intro]);
  expect(await runTurn("p1", ["yes"], both)).toBe("for the model");
  expect(both.signal).not.toHaveBeenCalled();

  const late = deps("active", [], undefined, false);
  late.db.openIntros.mockResolvedValue([intro]);
  expect(await runTurn("p1", ["yes"], late)).toBe("too late");
  expect(late.db.saveReply).not.toHaveBeenCalled();
  expect(late.db.saveIntroAnswer).not.toHaveBeenCalled();
});

const greeter: OpenQuestion = { passId: "g", kind: "greeter", ...plan };
const stillIn: OpenQuestion = { passId: "s", kind: "still_in", ...plan };
/** The fixed line an answer saved, as the turn saves it. */
const line = (key: string, body: string) => ({ personId: "p1", body, kind: "reply", key });

test("yes to greeting: the session hears it and texts the names itself", async () => {
  const d = deps("active", [greeter]);
  expect(await runTurn("p1", ["yes"], d)).toBe("answered");
  expect(d.signal).toHaveBeenCalledWith("session-pl1", "greeterAnswer", ["g", true]);
  expect(d.db.saveReply).not.toHaveBeenCalled();
});

test("no to greeting: the session hears it, and one fixed line", async () => {
  const d = deps("active", [greeter]);
  expect(await runTurn("p1", ["no"], d)).toBe("answered");
  expect(d.signal).toHaveBeenCalledWith("session-pl1", "greeterAnswer", ["g", false]);
  expect(d.db.saveReply).toHaveBeenCalledWith(line("answer:greeter:g", copy.greeterNo()));
});

test("yes to greeting when someone already said yes: told so, and the session keeps it as the backup", async () => {
  const d = deps("active", [greeter]);
  d.db.greeterTaken.mockResolvedValue(true);
  expect(await runTurn("p1", ["yes"], d)).toBe("answered");
  expect(d.signal).toHaveBeenCalledWith("session-pl1", "greeterAnswer", ["g", true]);
  expect(d.db.saveReply).toHaveBeenCalledWith(line("answer:greeter:g", copy.greeterTaken()));
});

test("still in? yes, then no: the session hears each and keeps the first; so does the text", async () => {
  const d = deps("active", [stillIn]);
  expect(await runTurn("p1", ["yes"], d)).toBe("answered");
  expect(await runTurn("p1", ["no"], d)).toBe("answered");
  expect(d.signal.mock.calls).toEqual([
    ["session-pl1", "stillInAnswer", ["s", true]],
    ["session-pl1", "stillInAnswer", ["s", false]],
  ]);
  expect(d.db.saveReply).toHaveBeenCalledWith(line("answer:still_in:s", copy.stillInYes()));
  expect(d.db.saveReply).toHaveBeenCalledWith(line("answer:still_in:s", copy.stillInNo())); // same key: not sent
});

test("a lone yes with two open questions goes to the model; a finished session is too late", async () => {
  for (const open of [
    [greeter, stillIn],
    [greeter, offer],
  ]) {
    const d = deps("active", open);
    expect(await runTurn("p1", ["yes"], d)).toBe("for the model");
    expect(d.signal).not.toHaveBeenCalled();
  }
  const late = deps("active", [stillIn], undefined, false);
  expect(await runTurn("p1", ["no"], late)).toBe("too late");
  expect(late.db.saveReply).not.toHaveBeenCalled();
});

test("a lone yes while their own plan waits for one goes to the model, not to the open offer", async () => {
  for (const text of ["yes", "no"]) {
    const d = deps("active", [offer]);
    expect(await runTurn("p1", [text], { ...d, planOpen: true })).toBe("for the model");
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
  // The owner's alert: once per text, and none of the member's words in it.
  expect(d.db.alertOwner).toHaveBeenCalledWith({
    body: copy.ownerAlertUnsafe(),
    key: "alert:unsafe:SM2",
  });
  expect(copy.ownerAlertUnsafe()).not.toMatch(/follow|p1|\+1/);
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
  expect(d.db.alertOwner).toHaveBeenCalledTimes(1); // the owner still hears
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

test("REPORT opens a report and asks what happened, without the model", async () => {
  const d = deps("active", [offer]);
  const model = vi.fn(async () => "");
  expect(await runTurn("p1", ["Report"], { ...d, model }, ["SM1"])).toBe("report");
  expect(d.db.startReport).toHaveBeenCalledWith({
    personId: "p1",
    kind: "other",
    step: "category",
    sid: "SM1",
  });
  expect(d.db.saveReply).toHaveBeenCalledWith({
    personId: "p1",
    body: copy.reportCategory(),
    kind: "reply",
    key: "report:SM1:0",
  });
  expect(model).not.toHaveBeenCalled();
});

test("while a report is open, a yes answers its question, not the open offer", async () => {
  const d = deps("active", [offer]);
  d.db.openReport.mockResolvedValue({ id: "r1", kind: "block", step: "who" });
  expect(await runTurn("p1", ["yes"], d, ["SM2"])).toBe("report");
  expect(d.signal).not.toHaveBeenCalled();
  expect(d.db.moveReport).toHaveBeenCalledWith("r1", {
    kind: "block",
    step: null,
    details: true,
    unsafe: false,
    replies: [copy.reportThanks()],
    sid: "SM2",
  });
});

test("STOP and felt unsafe still win over an open report, and close it", async () => {
  const stop = deps("active");
  stop.db.openReport.mockResolvedValue({ id: "r1", kind: "other", step: "category" });
  expect(await runTurn("p1", ["stop"], stop, ["SM1"])).toBe("stopped");
  expect(stop.db.closeReports).toHaveBeenCalledWith("p1");
  expect(stop.db.moveReport).not.toHaveBeenCalled();

  const unsafe = deps("active");
  unsafe.db.openReport.mockResolvedValue({ id: "r1", kind: "other", step: "category" });
  expect(await runTurn("p1", ["he followed me home"], unsafe, ["SM1"])).toBe("felt unsafe");
  expect(unsafe.db.closeReports).toHaveBeenCalledWith("p1");
  expect(unsafe.db.moveReport).not.toHaveBeenCalled();
});

test("REPORT from a stopped member is saved for a person, with no text back", async () => {
  const d = deps("stopped");
  expect(await runTurn("p1", ["BLOCK"], d, ["SM1"])).toBe("report");
  expect(d.db.startReport).toHaveBeenCalledWith({
    personId: "p1",
    kind: "block",
    step: null,
    sid: "SM1",
  });
  expect(d.db.saveReply).not.toHaveBeenCalled();
});

test("picking 4 in a report alerts the owner once per report, whichever text a retry comes through", async () => {
  const alert = { body: copy.ownerAlertUnsafe(), key: "alert:unsafe:r1" };
  const d = deps("active");
  d.db.openReport.mockResolvedValue({ id: "r1", kind: "other", step: "category" });
  await runTurn("p1", ["4"], d, ["SM9"]);
  expect(d.db.alertOwner.mock.calls).toEqual([[alert]]);

  // The turn again after a crash before the alert, with the text that opened the report (SM8)
  // and the one that picked 4 (SM9): the report holds both, and one key covers both.
  const again = deps("active");
  again.db.reportForText.mockResolvedValue({ id: "r1", kind: "felt_unsafe", step: "who" } as never);
  await runTurn("p1", ["REPORT", "4"], again, ["SM8", "SM9"]);
  expect(again.db.alertOwner.mock.calls).toEqual([[alert]]);
  expect(again.db.moveReport).not.toHaveBeenCalled();

  // Any other category alerts nobody.
  const other = deps("active");
  other.db.openReport.mockResolvedValue({ id: "r1", kind: "other", step: "category" });
  await runTurn("p1", ["2"], other, ["SM9"]);
  expect(other.db.alertOwner).not.toHaveBeenCalled();
});

test("an alert that can't be sent fails the turn only after the reply and the stop are done", async () => {
  const d = deps("active", [], { passIds: ["a"], requestIds: [] });
  d.db.alertOwner.mockRejectedValue(new Error("sms: Twilio answered 503"));
  await expect(runTurn("p1", ["someone grabbed me", "STOP"], d, ["SM1", "SM2"])).rejects.toThrow(
    "503",
  );
  expect(d.db.saveReport).toHaveBeenCalled();
  expect(d.db.saveReply).toHaveBeenCalled();
  expect(d.db.setStopped).toHaveBeenCalledWith("p1");

  // In a REPORT conversation too: the questions go out before the alert is tried.
  const report = deps("active");
  report.db.openReport.mockResolvedValue({ id: "r1", kind: "other", step: "category" });
  report.db.alertOwner.mockRejectedValue(new Error("sms: Twilio answered 503"));
  await expect(runTurn("p1", ["4"], report, ["SM9"])).rejects.toThrow("503");
  expect(report.db.saveReply).toHaveBeenCalledTimes(2);
});

// A member who signed up and hasn't confirmed their number (design 0004, section 7).
test("a pending member's YES confirms them; nothing else does anything, and none reach the model", async () => {
  for (const texts of [
    ["YES"],
    ["yes!"],
    ["hi", "Yes"],
    ["yes it's me"],
    ["Yep, that's my number"],
  ]) {
    const d = { ...deps("pending"), model: vi.fn(async () => "x") };
    expect(await runTurn("p1", texts, d)).toBe("confirmed");
    expect(d.db.confirmNumber).toHaveBeenCalledWith("p1");
    expect(d.model).not.toHaveBeenCalled();
  }
  for (const texts of [
    ["who is this?"],
    ["no"],
    ["REPORT"],
    ["yesterday?"],
    ["oh yes"],
    ["start"],
  ]) {
    const d = { ...deps("pending", [offer]), model: vi.fn(async () => "x") };
    expect(await runTurn("p1", texts, d)).toBe("ignored: not confirmed");
    expect(d.db.confirmNumber).not.toHaveBeenCalled();
    expect(d.model).not.toHaveBeenCalled();
    expect(d.signal).not.toHaveBeenCalled();
    expect(d.db.saveReply).not.toHaveBeenCalled(); // no text to a number nobody confirmed
    expect(d.db.startReport).not.toHaveBeenCalled();
  }
});

test("STOP and felt unsafe still win for a pending member", async () => {
  const stop = deps("pending");
  expect(await runTurn("p1", ["yes", "STOP"], stop)).toBe("stopped");
  expect(stop.db.setStopped).toHaveBeenCalledWith("p1");
  expect(stop.db.confirmNumber).not.toHaveBeenCalled();

  const unsafe = deps("pending");
  expect(await runTurn("p1", ["I feel unsafe"], unsafe, ["SM1"])).toBe("felt unsafe");
  expect(unsafe.db.confirmNumber).not.toHaveBeenCalled();
});

test("a yes from someone who became a member a moment ago isn't logged as a confirmation", async () => {
  const d = deps("pending");
  d.db.confirmNumber.mockResolvedValue(false);
  expect(await runTurn("p1", ["yes"], d)).toBe("ignored: not confirmed");
});

test("picking someone overlap introduced them to blocks at once, then thanks them", async () => {
  const d = deps("active");
  const sam = {
    personId: "sam",
    planId: "run",
    firstName: "Sam",
    venue: "Kits Beach",
    startsAt: new Date(0),
    timezone: "America/Vancouver",
  };
  d.db.introducedTo.mockResolvedValue([sam]);
  expect(await runTurn("p1", ["BLOCK"], d, ["SM1"])).toBe("report");
  expect(d.db.saveReply).toHaveBeenLastCalledWith(
    expect.objectContaining({ body: copy.blockWho([sam]) }),
  );

  d.db.openReport.mockResolvedValue({ id: "r1", kind: "block", step: "who" });
  const order: string[] = [];
  d.db.resolveReport.mockImplementation(async () => {
    order.push("block");
    return "blocked" as const;
  });
  d.db.moveReport.mockImplementation(async () => void order.push("move"));
  expect(await runTurn("p1", ["1"], d, ["SM2"])).toBe("report");
  expect(d.db.resolveReport).toHaveBeenCalledWith("r1", "sam", "run");
  expect(order).toEqual(["block", "move"]);
  expect(d.db.moveReport).toHaveBeenCalledWith(
    "r1",
    expect.objectContaining({ step: null, details: false }),
  );
  expect(d.db.saveReply).toHaveBeenLastCalledWith(
    expect.objectContaining({ body: copy.reportThanks(), key: "report:SM2:0" }),
  );
});
