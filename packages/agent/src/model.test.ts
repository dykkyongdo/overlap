import type Anthropic from "@anthropic-ai/sdk";
import { fromLocal } from "@overlap/shared";
import { expect, test } from "vitest";
import { type Claude, capGate, capStatus, costUsd, monthStart, runModel } from "./model.ts";
import type { ToolContext } from "./tools.ts";

type Message = Anthropic.Beta.BetaMessage;
type Block = Message["content"][number];

const TZ = "America/Vancouver";
const NOW = fromLocal({ year: 2026, month: 11, day: 16, hour: 14, minute: 0 }, TZ);

/** A reply from Claude: its stop reason, its blocks, and some token counts. */
const answer = (stop_reason: Message["stop_reason"], content: unknown[]): Message =>
  ({
    content: content as Block[],
    stop_reason,
    usage: {
      input_tokens: 100,
      output_tokens: 20,
      cache_read_input_tokens: 900,
      cache_creation_input_tokens: 0,
    },
  }) as Message;
const use = (id: string, name: string, input: unknown) => ({ type: "tool_use", id, name, input });

type Result = Anthropic.Beta.BetaToolResultBlockParam;
/** The tool results in message `i` of a request Claude was sent. */
const resultsIn = (request: Anthropic.Beta.BetaMessageParam[] | undefined, i: number) =>
  (request?.[i]?.content ?? []) as Result[];

/** A fake Claude that plays back answers in order and keeps what it was sent. */
function scripted(...answers: Message[]) {
  const sent: Anthropic.Beta.BetaMessageParam[][] = [];
  const claude: Claude = async (messages) => {
    sent.push(structuredClone(messages));
    const next = answers.shift();
    if (!next) throw new Error("Claude was asked once too often");
    return next;
  };
  return { claude, sent };
}

/** Only what these tests' tools touch; the tool tests cover the rest. */
function context() {
  const saved = { passes: 0, replies: [] as string[], started: 0 };
  const ctx = {
    personId: "person-1",
    member: { firstName: "Sam", city: "Vancouver", timezone: TZ, about: "", status: "active" },
    now: NOW,
    turnKey: "SMturn1",
    turn: { seenPlanIds: new Set<string>(), replies: 0, stopped: false },
    db: {
      searchPlans: async () => [
        {
          id: "plan-run",
          title: "5k run + coffee",
          description: "",
          tags: [],
          venue: "Kits Beach",
          startsAt: fromLocal({ year: 2026, month: 11, day: 19, hour: 18, minute: 0 }, TZ),
          timezone: TZ,
        },
      ],
      passFacts: async () => ({
        personStatus: "active",
        passesSentInLast7Days: 0,
        hasOpenPassForPlan: false,
      }),
      insertPass: async () => {
        saved.passes++;
        return true;
      },
      saveReply: async (r: { body: string }) => void saved.replies.push(r.body),
    },
    startWorkflow: async () => {
      saved.started++;
      return true;
    },
  } as unknown as ToolContext;
  return { ctx, saved };
}

test("search, then a pass, then a reply: each tool's result goes back before the next ask", async () => {
  const { ctx, saved } = context();
  const { claude, sent } = scripted(
    answer("tool_use", [
      { type: "thinking", thinking: "", signature: "sig" },
      use("t1", "search_plans", { query: "run", from: "2026-11-19", to: "2026-11-19" }),
    ]),
    answer("tool_use", [
      use("t2", "queue_pass", {
        plan_id: "plan-run",
        text_reason: "You said easy runs.",
        page_reason: "You said easy runs after work.",
      }),
      use("t3", "reply", {
        text: "Found one. I'll send it once it's checked.",
        needs_review: false,
      }),
    ]),
    answer("end_turn", [{ type: "text", text: "" }]),
  );

  const result = await runModel("anyone for a run thu?", ctx, claude);
  expect(result).toEqual({
    end: "done",
    calls: ["search_plans", "queue_pass", "reply"],
    usage: { input: 300, output: 60, cacheRead: 2700, cacheWrite: 0 },
  });
  expect(saved).toEqual({
    passes: 1,
    replies: ["Found one. I'll send it once it's checked."],
    started: 1,
  });

  // Round 2 saw the search result; round 3 saw both results in one message.
  expect(sent).toHaveLength(3);
  const round2 = sent[1] ?? [];
  expect(round2[1]?.role).toBe("assistant");
  // The assistant's whole content, thinking block and all, goes back unchanged.
  expect(round2[1]?.content).toEqual([
    { type: "thinking", thinking: "", signature: "sig" },
    use("t1", "search_plans", { query: "run", from: "2026-11-19", to: "2026-11-19" }),
  ]);
  const searchResult = resultsIn(round2, 2)[0];
  expect(searchResult?.tool_use_id).toBe("t1");
  expect(JSON.parse(String(searchResult?.content)).plans[0].plan_id).toBe("plan-run");
  const round3Results = resultsIn(sent[2], 4);
  expect(round3Results.map((r) => r.tool_use_id)).toEqual(["t2", "t3"]);
});

test("a refused call goes back as an error for Claude to fix", async () => {
  const { ctx, saved } = context();
  const { claude, sent } = scripted(
    // queue_pass without a search first: the server says no.
    answer("tool_use", [
      use("t1", "queue_pass", { plan_id: "plan-run", text_reason: "x.", page_reason: "x." }),
    ]),
    answer("end_turn", []),
  );
  expect((await runModel("hi", ctx, claude)).end).toBe("done");
  const result = resultsIn(sent[1], 2)[0];
  expect(result).toMatchObject({
    is_error: true,
    content: expect.stringContaining("search_plans"),
  });
  expect(saved.passes).toBe(0);
});

test("an unknown tool, or one only Object.prototype has, is an error result, not a crash", async () => {
  const { ctx } = context();
  const { claude, sent } = scripted(
    answer("tool_use", [
      use("t1", "send_to_everyone", {}),
      use("t2", "constructor", {}),
      use("t3", "__proto__", {}),
    ]),
    answer("end_turn", []),
  );
  expect((await runModel("hi", ctx, claude)).calls).toEqual([
    "send_to_everyone",
    "constructor",
    "__proto__",
  ]);
  expect(resultsIn(sent[1], 2).map((r) => r.is_error)).toEqual([true, true, true]);
  expect(resultsIn(sent[1], 2)[0]).toMatchObject({
    is_error: true,
  });
});

test("a refusal or a cut-off answer ends the turn and runs none of its tools", async () => {
  for (const stop of ["refusal", "max_tokens"] as const) {
    const { ctx, saved } = context();
    const { claude } = scripted(
      answer(stop, [use("t1", "reply", { text: "hi", needs_review: false })]),
    );
    const result = await runModel("hi", ctx, claude);
    expect(result.end).toBe(stop === "refusal" ? "refused" : "max_tokens");
    expect(result.calls).toEqual([]);
    expect(saved.replies).toEqual([]);
  }
});

test("a loop that won't end stops after 6 asks", async () => {
  const { ctx } = context();
  const rounds = Array.from({ length: 7 }, (_, i) =>
    answer("tool_use", [use(`t${i}`, "search_plans", { query: "", from: null, to: null })]),
  );
  const { claude, sent } = scripted(...rounds);
  const result = await runModel("hi", ctx, claude);
  expect(result.end).toBe("round cap");
  expect(sent).toHaveLength(6);
});

test("an error that isn't a refusal fails the turn, so the alarm runs it again", async () => {
  const { ctx } = context();
  ctx.db.saveReply = async () => {
    throw new Error("database down");
  };
  const { claude } = scripted(
    answer("tool_use", [use("t1", "reply", { text: "hi", needs_review: false })]),
  );
  await expect(runModel("hi", ctx, claude)).rejects.toThrow("database down");
});

test("a refusal after a reply reports the reply, so the caller sends nothing more", async () => {
  const { ctx, saved } = context();
  const { claude } = scripted(
    answer("tool_use", [use("t1", "reply", { text: "On it.", needs_review: false })]),
    answer("refusal", []),
  );
  const result = await runModel("hi", ctx, claude);
  expect(result).toMatchObject({ end: "refused", calls: ["reply"] });
  expect(saved.replies).toEqual(["On it."]);
  expect(ctx.turn.replies).toBe(1);
});

test("only end_turn is done; another stop with no tool call is unexpected", async () => {
  const { ctx } = context();
  const { claude } = scripted(answer("pause_turn", []));
  expect((await runModel("hi", ctx, claude)).end).toBe("unexpected stop");
});

test("each round's tokens are reported as it comes back, even when the turn then fails", async () => {
  const { ctx } = context();
  ctx.db.saveReply = async () => {
    throw new Error("database down");
  };
  const { claude } = scripted(
    answer("tool_use", [use("t1", "search_plans", { query: "", from: null, to: null })]),
    answer("tool_use", [use("t2", "reply", { text: "hi", needs_review: false })]),
  );
  const rounds: number[] = [];
  await expect(runModel("hi", ctx, claude, (u) => rounds.push(u.input))).rejects.toThrow(
    "database down",
  );
  expect(rounds).toEqual([100, 100]);
});

test("cost: Opus 5.5's prices, and the month's cap flags at US$2 and stops at US$5", () => {
  // One turn from the local run on 2026-11-12: about three cents.
  // 2659 x $4 + 694 x $20 + 11016 x $0.20, per million.
  expect(costUsd({ input: 2659, output: 694, cacheRead: 11016, cacheWrite: 0 })).toBeCloseTo(
    0.026719,
    6,
  );
  expect(costUsd({ input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 1_000_000 })).toBe(9);
  expect([0, 1.99, 2, 4.99, 5, 12].map(capStatus)).toEqual([
    "ok",
    "ok",
    "flag",
    "flag",
    "over",
    "over",
  ]);
});

test("the month starts on the 1st, in UTC", () => {
  expect(new Date(monthStart(new Date("2026-11-12T22:00:00Z"))).toISOString()).toBe(
    "2026-11-01T00:00:00.000Z",
  );
  // Vancouver's evening of November 30th is already December in UTC.
  expect(new Date(monthStart(new Date("2026-12-01T03:00:00Z"))).toISOString()).toBe(
    "2026-12-01T00:00:00.000Z",
  );
});

test("over the cap: Claude isn't called, and they're told once a month a person will reply", async () => {
  const saved: { body: string; kind: string; key: string }[] = [];
  const db = {
    saveReply: async (r: { body: string; kind: string; key: string }) => void saved.push(r),
  };
  const now = new Date("2026-11-12T22:00:00Z");

  expect(await capGate("p1", 1.5, now, db)).toBeNull();
  expect(await capGate("p1", 2.5, now, db)).toBeNull(); // flagged, but the turn goes on
  expect(saved).toEqual([]);

  expect(await capGate("p1", 5.01, now, db)).toBe("over the cap (US$5.01 this month)");
  await capGate("p1", 5.2, new Date("2026-11-30T23:00:00Z"), db);
  await capGate("p1", 5.2, new Date("2026-12-02T10:00:00Z"), db);
  // One key per month: saveReply keeps the first of each, so the text goes once a month.
  expect(saved.map((r) => r.key)).toEqual(["cap:p1:2026-11", "cap:p1:2026-11", "cap:p1:2026-12"]);
  expect(saved[0]).toMatchObject({
    kind: "reply",
    body: "Got it. A person from overlap will read your texts and get back to you.",
  });
});
