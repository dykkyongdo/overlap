import { copy, fromLocal, TASK_QUEUE } from "@overlap/shared";
import { describe, expect, test } from "vitest";
import type {
  ComingYes,
  CompanyPlan,
  OpenIntro,
  OpenQuestion,
  PassFacts,
  PlanResult,
  ProposedPlan,
} from "./db.ts";
import {
  answerGreeterTool,
  answerIntroTool,
  answerPass,
  answerStillInTool,
  cantMakeItTool,
  confirmPlan,
  dropStandingAsk,
  findCompany,
  HANDLERS,
  idFrom,
  keepLooking,
  keepStandingAsk,
  offerOptions,
  openDraft,
  type PlanDraft,
  proposeIntro,
  proposePlan,
  queuePass,
  recordFeedback,
  reply,
  searchPlans,
  stopTexts,
  TOOLS,
  type ToolContext,
  ToolRefusal,
  updatePreferences,
} from "./tools.ts";

const TZ = "America/Vancouver";
// Monday 2026-11-16, 2 pm in Vancouver.
const NOW = fromLocal({ year: 2026, month: 11, day: 16, hour: 14, minute: 0 }, TZ);
const THU_6PM = fromLocal({ year: 2026, month: 11, day: 19, hour: 18, minute: 0 }, TZ);
const run: PlanResult = {
  id: "plan-run",
  title: "5k run + coffee",
  description: "Easy pace.",
  tags: ["running"],
  venue: "Kits Beach",
  startsAt: THU_6PM,
  timezone: TZ,
  offerable: true,
};

/** A turn with fakes that record what they were asked. */
function turn(
  opts: {
    plans?: PlanResult[];
    facts?: Partial<PassFacts>;
    passSaved?: boolean;
    open?: OpenQuestion[];
    greeterTaken?: boolean;
    signalled?: boolean;
    company?: CompanyPlan[];
    introSaved?: boolean;
    intros?: OpenIntro[];
    /** Plans switched off since the search. */
    goneNow?: string[];
    /** Their active standing asks. */
    asks?: { id: string; words: string }[];
    /** Coming plans they said yes to. */
    yeses?: ComingYes[];
  } = {},
) {
  const calls = {
    search: [] as { query: string; from: Date; to: Date }[],
    passes: [] as unknown[],
    requests: [] as { id: string; expiresAt: Date }[],
    intros: [] as { id: string; personId: string; planId: string; workflowId: string }[],
    replies: [] as { body: string; kind: string; key: string }[],
    started: [] as { workflowId: string; workflowType: string; args: unknown[] }[],
    summary: "",
    drafts: [] as PlanDraft[],
    proposed: [] as ProposedPlan[],
    about: "",
    signals: [] as unknown[][],
    cancelled: [] as string[],
    db: [] as string[],
  };
  let openRequest: string | undefined;
  const asks = [...(opts.asks ?? [])];
  const ctx: ToolContext = {
    personId: "person-1",
    member: { firstName: "Sam", city: "Vancouver", timezone: TZ, about: "", status: "active" },
    now: NOW,
    turnKey: "SMturn1",
    turn: { seen: new Map(), replies: 0, stopped: false },
    db: {
      searchPlans: async (_p, query, from, to) => {
        calls.search.push({ query, from, to });
        return opts.plans ?? [run];
      },
      passFacts: async () => ({
        personStatus: "active",
        passesSentInLast7Days: 0,
        hasOpenPassForPlan: false,
        blockedAtPlan: false,
        ...opts.facts,
      }),
      offerableNow: async (_p, ids) => ids.filter((id) => !opts.goneNow?.includes(id)),
      deleteOptions: async (_p, ids) => void calls.db.push(`deleteOptions:${ids.join(",")}`),
      timeOptions: async (_p, ids, key) =>
        void calls.db.push(`timeOptions:${ids.join(",")}:${key}`),
      insertPass: async (p) => {
        calls.passes.push(p);
        return opts.passSaved ?? true;
      },
      insertRequest: async (r) => {
        calls.requests.push(r);
        openRequest ??= r.id;
        return { id: openRequest, text: "a run", ours: openRequest === r.id };
      },
      openIntros: async () => opts.intros ?? [],
      saveIntroAnswer: async (id, side, yes) => {
        calls.db.push(`saveIntroAnswer:${id}:${side}:${yes}`);
      },
      companyPlans: async () => opts.company ?? [],
      comingYeses: async () => opts.yeses ?? [],
      cantMakeIt: async (passId) => {
        calls.db.push(`cantMakeIt:${passId}`);
        return true;
      },
      insertIntro: async (i) => {
        calls.intros.push(i);
        return opts.introSaved ?? true;
      },
      saveReply: async (r) => {
        calls.replies.push(r);
        calls.db.push(`saveReply:${r.key}`);
      },
      setAbout: async (_p, about) => {
        calls.about = about;
      },
      openQuestions: async () => opts.open ?? [],
      greeterTaken: async () => opts.greeterTaken ?? false,
      setStopped: async () => void calls.db.push("setStopped"),
      openWork: async () => ({ passIds: ["p9"], requestIds: ["r9"] }),
      closeOpenWork: async () => void calls.db.push("closeOpenWork"),
      standingAsks: async () => [...asks],
      keepStandingAsk: async ({ id, words }) => {
        calls.db.push(`keepStandingAsk:${words}`);
        if (!asks.some((a) => a.id === id)) asks.push({ id, words });
      },
      dropStandingAsk: async (_p, id) => {
        const i = asks.findIndex((a) => a.id === id);
        if (i >= 0) asks.splice(i, 1);
        return i >= 0;
      },
      proposePlan: async (p) => void calls.proposed.push(p),
      saveReport: async (r) => void calls.db.push(`report:${r.kind}:${r.sid}`),
      alertOwner: async (a) => {
        calls.db.push(a.key);
        return true;
      },
    },
    signal: async (...args) => {
      calls.signals.push(args);
      return opts.signalled ?? true;
    },
    cancel: async (id) => {
      calls.cancelled.push(id);
      calls.db.push(`cancel:${id}`);
    },
    startWorkflow: async (s) => {
      calls.started.push(s);
      return true;
    },
    setSummary: (s) => {
      calls.summary = s;
    },
    setDraft: (d) => void calls.drafts.push(d),
  };
  return { ctx, calls };
}

describe("search_plans", () => {
  test("defaults to now through 14 days, and gives the model structured fields", async () => {
    const { ctx, calls } = turn();
    const out = await searchPlans({ query: "run", from: null, to: null }, ctx);
    expect(calls.search[0]?.from).toEqual(NOW);
    expect(calls.search[0]?.to.getTime()).toBe(NOW.getTime() + 14 * 86_400_000);
    expect(out.plans).toEqual([
      {
        plan_id: "plan-run",
        title: "5k run + coffee",
        when: "Thu 6pm",
        date: "2026-11-19",
        venue: "Kits Beach",
        tags: ["running"],
        description: "Easy pace.",
        offerable: true,
      },
    ]);
    expect(ctx.turn.seen.has("plan-run")).toBe(true);
  });

  test("a day means the whole day in their time zone, clamped to the window", async () => {
    const { ctx, calls } = turn();
    await searchPlans({ query: "", from: "2026-11-19", to: "2026-11-19" }, ctx);
    expect(calls.search[0]?.from).toEqual(
      fromLocal({ year: 2026, month: 11, day: 19, hour: 0, minute: 0 }, TZ),
    );
    expect(calls.search[0]?.to.getTime()).toBe(
      fromLocal({ year: 2026, month: 11, day: 20, hour: 0, minute: 0 }, TZ).getTime() - 1,
    );

    // Yesterday starts now; a month out stops at 14 days; a window fully past finds nothing.
    await searchPlans({ query: "", from: "2026-11-15", to: "2026-12-31" }, ctx);
    expect(calls.search[1]?.from).toEqual(NOW);
    expect(calls.search[1]?.to.getTime()).toBe(NOW.getTime() + 14 * 86_400_000);
    expect(await searchPlans({ query: "", from: "2026-11-01", to: "2026-11-02" }, ctx)).toEqual({
      plans: [],
    });
    expect(calls.search).toHaveLength(2);
  });

  test("a date that isn't one is refused", async () => {
    const { ctx } = turn();
    await expect(searchPlans({ query: "", from: "thursday", to: null }, ctx)).rejects.toThrow(
      ToolRefusal,
    );
  });
});

describe("queue_pass", () => {
  const input = {
    plan_id: "plan-run",
    text_reason: "You said easy evening runs.",
    page_reason: "You said you're eight months sober and want easy evening runs.",
  };

  test("a plan from this turn's search becomes an asked pass and starts its workflow", async () => {
    const { ctx, calls } = turn();
    await searchPlans({ query: "run", from: null, to: null }, ctx);
    expect(await queuePass(input, ctx)).toMatchObject({ queued: true });

    const id = await idFrom("SMturn1", "pass", "plan-run");
    expect(calls.passes).toEqual([
      {
        id,
        personId: "person-1",
        planId: "plan-run",
        reason: input.page_reason,
        textReason: input.text_reason,
        workflowId: `pass-${id}`,
      },
    ]);
    expect(calls.started).toEqual([
      { workflowId: `pass-${id}`, workflowType: "PassWorkflow", taskQueue: TASK_QUEUE, args: [id] },
    ]);
  });

  test("a plan the model didn't get from search is refused", async () => {
    const { ctx, calls } = turn();
    await expect(queuePass(input, ctx)).rejects.toThrow("search_plans");
    expect(calls.passes).toEqual([]);
  });

  test("a sensitive word in the text's reason is refused; the page may keep it", async () => {
    const { ctx, calls } = turn();
    await searchPlans({ query: "run", from: null, to: null }, ctx);
    await expect(
      queuePass({ ...input, text_reason: "You said you're eight months sober." }, ctx),
    ).rejects.toThrow("sensitive");
    expect(calls.passes).toEqual([]);
  });

  test("the rules still hold: a stopped member, a plan already offered", async () => {
    for (const facts of [{ personStatus: "stopped" as const }, { hasOpenPassForPlan: true }]) {
      const { ctx, calls } = turn({ facts });
      await searchPlans({ query: "run", from: null, to: null }, ctx);
      await expect(queuePass(input, ctx)).rejects.toThrow(ToolRefusal);
      expect(calls.passes).toEqual([]);
    }
  });

  test("another pass for the plan got in first: refused, and no workflow starts", async () => {
    const { ctx, calls } = turn({ passSaved: false });
    await searchPlans({ query: "run", from: null, to: null }, ctx);
    await expect(queuePass(input, ctx)).rejects.toThrow("already_offered");
    expect(calls.started).toEqual([]);
  });

  test("a plan someone they're blocked from is going to is refused without saying why", async () => {
    const { ctx, calls } = turn({ facts: { blockedAtPlan: true } });
    await searchPlans({ query: "run", from: null, to: null }, ctx);
    await expect(
      queuePass(
        { plan_id: run.id, text_reason: "You said runs.", page_reason: "You said runs." },
        ctx,
      ),
    ).rejects.toThrow("Can't queue this pass: not_available.");
    expect(calls.passes).toEqual([]);
    expect(calls.started).toEqual([]);
  });

  test("an asked pass skips the weekly limit", async () => {
    const { ctx } = turn({ facts: { passesSentInLast7Days: 5 } });
    await searchPlans({ query: "run", from: null, to: null }, ctx);
    expect(await queuePass(input, ctx)).toMatchObject({ queued: true });
  });

  test("a retried turn makes the same pass id", async () => {
    expect(await idFrom("SMturn1", "pass", "plan-run")).toBe(
      await idFrom("SMturn1", "pass", "plan-run"),
    );
    expect(await idFrom("SMturn1", "pass", "plan-run")).not.toBe(
      await idFrom("SMturn2", "pass", "plan-run"),
    );
    expect(await idFrom("x")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe("offer_options", () => {
  const SAT_10AM = fromLocal({ year: 2026, month: 11, day: 21, hour: 10, minute: 0 }, TZ);
  const games: PlanResult = { ...run, id: "plan-games", title: "Board games", startsAt: SAT_10AM };
  const hike: PlanResult = { ...run, id: "plan-hike", title: "Hike", venue: "Deep Cove" };
  const waits: PlanResult = { ...run, id: "plan-waits", offerable: false };
  const searched = async (plans: PlanResult[], opts: Parameters<typeof turn>[0] = {}) => {
    const t = turn({ ...opts, plans });
    await searchPlans({ query: "", from: null, to: null }, t.ctx);
    return t;
  };

  test("offerable plans: one text, soonest first, and each an option already sent", async () => {
    const { ctx, calls } = await searched([games, run]);
    expect(await offerOptions({ plan_ids: ["plan-games", "plan-run"] }, ctx)).toMatchObject({
      sent: true,
    });

    const ids = [
      await idFrom("SMturn1", "option", "plan-run"),
      await idFrom("SMturn1", "option", "plan-games"),
    ];
    expect(calls.passes).toEqual(
      ["plan-run", "plan-games"].map((planId, i) => ({
        id: ids[i],
        personId: "person-1",
        planId,
        reason: "",
        textReason: null,
        workflowId: `pass-${ids[i]}`,
        option: { no: i + 1, sentAt: NOW },
      })),
    );
    expect(calls.started.map((s) => s.args)).toEqual(ids.map((id) => [id, true]));
    expect(calls.replies).toEqual([
      {
        personId: "person-1",
        body: copy.options([run, games]),
        kind: "reply",
        key: "turn:SMturn1:reply:0",
      },
    ]);
    // The text after the passes, then the list timed by that text.
    expect(calls.db.slice(-2)).toEqual([
      "saveReply:turn:SMturn1:reply:0",
      `timeOptions:${ids.join(",")}:turn:SMturn1:reply:0`,
    ]);
    expect(ctx.turn.replies).toBe(1);
  });

  test("four plans, none, the same one twice, or one not from this turn's search: refused", async () => {
    const { ctx, calls } = await searched([run, games, hike]);
    for (const plan_ids of [
      ["plan-run", "plan-games", "plan-hike", "plan-run"],
      [],
      ["plan-run", "plan-run"],
      ["plan-run", "plan-elsewhere"],
    ]) {
      await expect(offerOptions({ plan_ids }, ctx)).rejects.toThrow(ToolRefusal);
    }
    expect(calls.passes).toEqual([]);
    expect(calls.replies).toEqual([]);
  });

  test("a plan that needs a person's approval is refused, pointing to queue_pass", async () => {
    const { ctx, calls } = await searched([run, waits]);
    await expect(offerOptions({ plan_ids: ["plan-run", "plan-waits"] }, ctx)).rejects.toThrow(
      "A person checks these first: plan-waits. Offer the others, or queue_pass the best of these.",
    );
    expect(calls.passes).toEqual([]);
    expect(calls.replies).toEqual([]);
    // Queued instead: it waits for a person, as any pass did before.
    expect(
      await queuePass(
        { plan_id: "plan-waits", text_reason: "You said runs.", page_reason: "You said runs." },
        ctx,
      ),
    ).toMatchObject({ queued: true });
    expect(calls.started.map((s) => s.args)).toEqual([
      [await idFrom("SMturn1", "pass", "plan-waits")],
    ]);
  });

  test("the pass rules still hold, checked before anything is written", async () => {
    for (const facts of [
      { personStatus: "stopped" as const },
      { hasOpenPassForPlan: true },
      { blockedAtPlan: true },
    ]) {
      const { ctx, calls } = await searched([run, games], { facts });
      await expect(offerOptions({ plan_ids: ["plan-run", "plan-games"] }, ctx)).rejects.toThrow(
        "Can't offer plan-run",
      );
      expect(calls.passes).toEqual([]);
      expect(calls.replies).toEqual([]);
    }
  });

  test("a plan switched off since the search is refused, and nothing is written", async () => {
    const { ctx, calls } = await searched([run, games], { goneNow: ["plan-games"] });
    await expect(offerOptions({ plan_ids: ["plan-run", "plan-games"] }, ctx)).rejects.toThrow(
      "No longer available: plan-games. Leave them out.",
    );
    expect(calls.passes).toEqual([]);
    expect(calls.replies).toEqual([]);
  });

  test("a write that fails part-way undoes the options already written, and sends nothing", async () => {
    const [runId, gamesId] = [
      await idFrom("SMturn1", "option", "plan-run"),
      await idFrom("SMturn1", "option", "plan-games"),
    ];
    // Another pass for the second plan got in first: only the first was written.
    const raced = await searched([run, games]);
    raced.ctx.db.insertPass = async (p) => p.planId === "plan-run";
    // Temporal can't start the second: both were written.
    const down = await searched([run, games]);
    down.ctx.startWorkflow = async (s) => {
      if (s.workflowId === `pass-${gamesId}`) throw new Error("Temporal start failed: 503");
      return true;
    };
    for (const [{ ctx, calls }, why, undone] of [
      [raced, "already_offered", [runId]],
      [down, "503", [runId, gamesId]],
    ] as const) {
      await expect(offerOptions({ plan_ids: ["plan-run", "plan-games"] }, ctx)).rejects.toThrow(
        why,
      );
      expect(calls.cancelled).toEqual(undone.map((id) => `pass-${id}`));
      expect(calls.db).toContain(`deleteOptions:${undone.join(",")}`);
      expect(calls.replies).toEqual([]);
      expect(ctx.turn.replies).toBe(0);
    }
  });

  test("no third text in a turn", async () => {
    const { ctx, calls } = await searched([run]);
    ctx.turn.replies = 2;
    await expect(offerOptions({ plan_ids: ["plan-run"] }, ctx)).rejects.toThrow("Already 2");
    expect(calls.passes).toEqual([]);
  });
});

describe("keep_looking", () => {
  test("saves a request for a week by default and starts its workflow", async () => {
    const { ctx, calls } = turn();
    expect(await keepLooking({ request: "a run thursday", until: null }, ctx)).toEqual({
      looking: true,
      until: "2026-11-23",
    });
    const id = await idFrom("SMturn1", "request");
    expect(calls.requests[0]).toMatchObject({
      id,
      expiresAt: new Date(NOW.getTime() + 7 * 86_400_000),
    });
    expect(calls.started[0]).toMatchObject({
      workflowId: `request-${id}`,
      workflowType: "RequestWorkflow",
    });
  });

  test("until is the end of that day, at most 14 days out, never in the past", async () => {
    const { ctx, calls } = turn();
    await keepLooking({ request: "a run", until: "2027-01-31" }, ctx);
    expect(calls.requests[0]?.expiresAt.getTime()).toBe(NOW.getTime() + 14 * 86_400_000);
    await expect(
      keepLooking({ request: "a run", until: "2026-11-01" }, turn().ctx),
    ).rejects.toThrow("past");
  });

  test("a second ask isn't saved, says which search carries on, and starts nothing", async () => {
    const { ctx, calls } = turn();
    await keepLooking({ request: "a run", until: null }, ctx);
    ctx.turnKey = "SMturn2";
    expect(await keepLooking({ request: "a hike", until: null }, ctx)).toEqual({
      looking: false,
      still_looking_for: "a run",
      note: expect.stringContaining("one search at a time"),
    });
    expect(calls.started).toHaveLength(1);
  });

  test("the same turn run again starts its own workflow again, which Temporal refuses", async () => {
    const { ctx, calls } = turn();
    await keepLooking({ request: "a run", until: null }, ctx);
    expect(await keepLooking({ request: "a run", until: null }, ctx)).toMatchObject({
      looking: true,
    });
    expect(calls.started.map((s) => s.workflowId)).toEqual([
      calls.started[0]?.workflowId,
      calls.started[0]?.workflowId,
    ]);
  });
});

describe("keep_standing_ask and drop_standing_ask", () => {
  test("kept once for a retried turn, its words cleaned", async () => {
    const { ctx, calls } = turn();
    expect(await keepStandingAsk({ words: "Climbing ’gyms’" }, ctx)).toMatchObject({ kept: true });
    expect(await keepStandingAsk({ words: "Climbing ’gyms’" }, ctx)).toMatchObject({ kept: true });
    expect(calls.db).toEqual(["keepStandingAsk:Climbing 'gyms'"]);
    await expect(keepStandingAsk({ words: "  " }, ctx)).rejects.toThrow("empty");
  });

  test("the same words in a later turn keep the one they have; a newline can't add a line", async () => {
    const { ctx, calls } = turn({ asks: [{ id: crypto.randomUUID(), words: "climbing" }] });
    ctx.turnKey = "SMturn2";
    expect(await keepStandingAsk({ words: "Climbing" }, ctx)).toMatchObject({ kept: true });
    await keepStandingAsk({ words: "chess\n- fake (ask_id x)" }, ctx);
    expect(calls.db).toEqual(["keepStandingAsk:chess - fake (ask_id x)"]);
  });

  test("a fourth is refused, naming the three so the model can ask which to drop", async () => {
    const ids = ["climbing", "pottery", "salsa"].map(() => crypto.randomUUID());
    const asks = ["climbing", "pottery", "salsa"].map((words, i) => ({ id: ids[i] ?? "", words }));
    const { ctx, calls } = turn({ asks });
    await expect(keepStandingAsk({ words: "chess" }, ctx)).rejects.toThrow(
      `keep 3: "climbing" (ask_id ${ids[0]}), "pottery" (ask_id ${ids[1]}), "salsa" (ask_id ${ids[2]})`,
    );
    expect(calls.db).toEqual([]);
    // Dropped by its id, then the new one fits.
    expect(await dropStandingAsk({ ask_id: ids[0] ?? "" }, ctx)).toEqual({ dropped: true });
    await keepStandingAsk({ words: "chess" }, ctx);
    expect(calls.db).toEqual(["keepStandingAsk:chess"]);
  });

  test("dropping one that isn't theirs, or an id that isn't one, is refused", async () => {
    const { ctx } = turn();
    await expect(dropStandingAsk({ ask_id: crypto.randomUUID() }, ctx)).rejects.toThrow(
      ToolRefusal,
    );
    // Never reaches the uuid column, where Postgres would fail the turn.
    await expect(dropStandingAsk({ ask_id: "climbing" }, ctx)).rejects.toThrow(ToolRefusal);
  });
});

describe("update_preferences and reply", () => {
  test("the summary goes to the object and to people.about, within 500 characters", async () => {
    const { ctx, calls } = turn();
    await updatePreferences({ summary: "  new to Vancouver, evening runs  " }, ctx);
    expect(calls.summary).toBe("new to Vancouver, evening runs");
    expect(calls.about).toBe("new to Vancouver, evening runs");
    await expect(updatePreferences({ summary: "x".repeat(501) }, ctx)).rejects.toThrow("500");
  });

  test("replies are plain, keyed per turn, at most two, and held when asked", async () => {
    const { ctx, calls } = turn();
    await reply({ text: "On it — I’ll look.", needs_review: false }, ctx);
    expect(await reply({ text: "Sam? I can't say.", needs_review: true }, ctx)).toMatchObject({
      held: true,
    });
    await expect(reply({ text: "third", needs_review: false }, ctx)).rejects.toThrow("2 replies");
    expect(calls.replies).toEqual([
      {
        personId: "person-1",
        body: "On it - I'll look.",
        kind: "reply",
        key: "turn:SMturn1:reply:0",
      },
      {
        personId: "person-1",
        body: "Sam? I can't say.",
        kind: "reply_held",
        key: "turn:SMturn1:reply:1",
      },
    ]);
  });

  test("a reply too long or empty is refused", async () => {
    const { ctx, calls } = turn();
    await expect(reply({ text: "x".repeat(307), needs_review: false }, ctx)).rejects.toThrow("306");
    await expect(reply({ text: "  ", needs_review: false }, ctx)).rejects.toThrow("empty");
    expect(calls.replies).toEqual([]);
  });
});

describe("record_feedback, answer_pass and stop_texts", () => {
  const plan = {
    planId: "pl1",
    title: "5k run",
    startsAt: new Date(0),
    timezone: "America/Vancouver",
  };
  const followUp: OpenQuestion = { passId: "p1", kind: "follow_up", ...plan };
  const offer: OpenQuestion = { passId: "p2", kind: "offer", ...plan };

  test("feedback goes to an open follow-up's workflow, with the note and see-again", async () => {
    const { ctx, calls } = turn({ open: [followUp, offer] });
    const input = {
      pass_id: "p1",
      feedback: "loved",
      note: " a bit fast ",
      see_again: true,
    } as const;
    expect(await recordFeedback(input, ctx)).toEqual({ recorded: true });
    expect(calls.signals).toEqual([["pass-p1", "feedback", ["loved", "a bit fast", true]]]);

    // An empty note and an unknown see-again are sent as null.
    await recordFeedback({ ...input, feedback: "didnt_make_it", note: "  ", see_again: null }, ctx);
    expect(calls.signals[1]).toEqual(["pass-p1", "feedback", ["didnt_make_it", null, null]]);
  });

  test("feedback for a pass that isn't an open follow-up is refused", async () => {
    const { ctx, calls } = turn({ open: [followUp, offer] });
    const input = { feedback: "fine", note: null, see_again: null } as const;
    await expect(recordFeedback({ ...input, pass_id: "p2" }, ctx)).rejects.toThrow("p1");
    await expect(
      recordFeedback({ ...input, pass_id: "p1", feedback: "meh" as never }, ctx),
    ).rejects.toThrow("feedback must be");
    await expect(recordFeedback({ ...input, pass_id: "p1" }, turn().ctx)).rejects.toThrow(
      "no open follow-up",
    );
    expect(calls.signals).toEqual([]);
  });

  test("answer_greeter and answer_still_in: only their own open question, to the session", async () => {
    const greeter: OpenQuestion = { passId: "g", kind: "greeter", ...plan };
    const stillIn: OpenQuestion = { passId: "s", kind: "still_in", ...plan };
    const { ctx, calls } = turn({ open: [greeter, stillIn, offer] });
    expect(await answerGreeterTool({ pass_id: "g", yes: true }, ctx)).toMatchObject({
      answered: true,
    });
    expect(await answerStillInTool({ pass_id: "s", yes: false }, ctx)).toMatchObject({
      answered: true,
    });
    expect(calls.signals).toEqual([
      ["session-pl1", "greeterAnswer", ["g", true]],
      ["session-pl1", "stillInAnswer", ["s", false]],
    ]);
    expect(calls.replies.map((r) => r.body)).toEqual([copy.stillInNo()]);
    expect(ctx.turn.replies).toBe(1);
    await expect(answerGreeterTool({ pass_id: "s", yes: true }, ctx)).rejects.toThrow("g");
    await expect(answerStillInTool({ pass_id: "p2", yes: true }, ctx)).rejects.toThrow(ToolRefusal);

    const late = turn({ open: [stillIn], signalled: false });
    expect(await answerStillInTool({ pass_id: "s", yes: false }, late.ctx)).toMatchObject({
      answered: false,
    });
    expect(late.calls.replies).toEqual([]);
  });

  test("an answer goes only to an open offer; a finished workflow is too late", async () => {
    const { ctx, calls } = turn({ open: [followUp, offer] });
    expect(await answerPass({ pass_id: "p2", yes: true }, ctx)).toMatchObject({ answered: true });
    expect(calls.signals).toEqual([["pass-p2", "answer", [true]]]);
    await expect(answerPass({ pass_id: "p1", yes: true }, ctx)).rejects.toThrow(ToolRefusal);

    const late = turn({ open: [offer], signalled: false });
    expect(await answerPass({ pass_id: "p2", yes: false }, late.ctx)).toMatchObject({
      answered: false,
    });
  });

  test("answer_intro: only an open introduction, the workflow first, one fixed line for a yes", async () => {
    const intro: OpenIntro = { introId: "i1", side: "asker", ...plan };
    const { ctx, calls } = turn({ intros: [intro] });
    await expect(answerIntroTool({ intro_id: "i2", yes: true }, ctx)).rejects.toThrow(ToolRefusal);
    expect(await answerIntroTool({ intro_id: "i1", yes: true }, ctx)).toMatchObject({
      answered: true,
    });
    expect(calls.signals).toEqual([["intro-i1", "introAnswer", ["asker", true]]]);
    expect(calls.replies).toEqual([
      { personId: "person-1", body: copy.introYes(), kind: "reply", key: "intro:i1:asker:yes" },
    ]);
    expect(calls.db).toEqual(["saveReply:intro:i1:asker:yes", "saveIntroAnswer:i1:asker:true"]);
    expect(ctx.turn.replies).toBe(1);

    const late = turn({ intros: [intro], signalled: false });
    expect(await answerIntroTool({ intro_id: "i1", yes: false }, late.ctx)).toMatchObject({
      answered: false,
    });
    expect(late.calls.db).toEqual([]);
  });

  test("stop_texts says goodbye first, then stops them as STOP does, in order", async () => {
    const { ctx, calls } = turn();
    expect(await stopTexts({}, ctx)).toMatchObject({ stopped: true });
    // The goodbye before the stop, so a retried turn that finds them stopped has already sent it.
    expect(calls.db).toEqual([
      "saveReply:turn:SMturn1:stopped",
      "setStopped",
      "cancel:pass-p9",
      "cancel:request-r9",
      "closeOpenWork",
    ]);
    expect(calls.replies).toEqual([
      {
        personId: "person-1",
        body: "Okay, I'll stop texting you. Text START if you ever want me back.",
        kind: "reply",
        key: "turn:SMturn1:stopped",
      },
    ]);
  });

  test("after stop_texts no other tool acts or texts in that turn", async () => {
    const { ctx, calls } = turn({ open: [offer] });
    await HANDLERS.stop_texts?.({} as never, ctx);
    const after = calls.db.length;
    for (const [name, input] of [
      ["reply", { text: "bye!", needs_review: false }],
      ["keep_looking", { request: "a run", until: null }],
      ["search_plans", { query: "", from: null, to: null }],
      ["answer_pass", { pass_id: "p2", yes: true }],
    ] as const) {
      await expect(HANDLERS[name]?.(input as never, ctx)).rejects.toThrow(ToolRefusal);
    }
    expect(calls.db).toHaveLength(after);
    expect(calls.requests).toEqual([]);
    expect(calls.signals).toEqual([]);
  });

  test("a retried turn saves the same goodbye key and stops again harmlessly", async () => {
    const first = turn();
    await stopTexts({}, first.ctx);
    const retry = turn(); // a fresh turn with the same first unread MessageSid
    await stopTexts({}, retry.ctx);
    expect(retry.calls.replies.map((r) => r.key)).toEqual(first.calls.replies.map((r) => r.key));
    expect(retry.calls.db).toEqual(first.calls.db);
  });
});

test("report_unsafe sends the fixed words and reports once, and leaves room for one reply", async () => {
  const { ctx, calls } = turn();
  expect(await HANDLERS.report_unsafe?.({} as never, ctx)).toMatchObject({ reported: true });
  // The report is saved before the reply, so a person hears of it even if the reply fails; the
  // owner's alert comes after the member's own words.
  expect(calls.db).toEqual([
    "report:felt_unsafe:SMturn1",
    "saveReply:unsafe:SMturn1",
    "alert:unsafe:SMturn1",
  ]);
  expect(calls.replies).toEqual([
    { personId: "person-1", body: copy.feltUnsafe(), kind: "reply", key: "unsafe:SMturn1" },
  ]);
  await reply({ text: "I'm sorry that happened.", needs_review: false }, ctx);
  await expect(reply({ text: "one more", needs_review: false }, ctx)).rejects.toThrow("2 replies");
});

test("every tool has a strict schema and a handler", () => {
  for (const tool of TOOLS) {
    expect(tool.strict).toBe(true);
    expect(tool.input_schema.additionalProperties).toBe(false);
    expect([...tool.input_schema.required].sort()).toEqual(
      Object.keys(tool.input_schema.properties).sort(),
    );
    expect(HANDLERS[tool.name]).toBeTypeOf("function");
  }
  expect(Object.keys(HANDLERS).sort()).toEqual(TOOLS.map((t) => t.name).sort());
});

describe("propose_plan and confirm_plan", () => {
  const hike = {
    title: "Sunday hike",
    starts_at: "2026-11-22T09:00",
    venue: "Lynn Canyon",
    meet_point: "the cafe by the gate",
    public_place: true,
    size: null,
  };
  /** The next text's turn, with what the member's object kept. */
  const next = (draft: PlanDraft | undefined, turnKey = "SMturn2", now = NOW) => {
    const t = turn();
    t.ctx.turnKey = turnKey;
    t.ctx.now = now;
    t.ctx.turn.draft = openDraft(draft, turnKey, now);
    return t;
  };

  test("reads the plan back in the server's words and saves nothing until their yes", async () => {
    const { ctx, calls } = turn();
    await proposePlan(hike, ctx);
    expect(calls.replies.map((r) => r.body)).toEqual([
      "So that's Sunday hike, Sun Nov 22 9am at Lynn Canyon. Meet at the cafe by the gate. Did I get that right?",
    ]);
    expect(calls.proposed).toEqual([]);
    // The model can't say yes for them in the same turn, nor in a retry of it.
    await expect(confirmPlan({}, ctx)).rejects.toThrow(ToolRefusal);
    await expect(confirmPlan({}, next(calls.drafts[0], "SMturn1").ctx)).rejects.toThrow(
      ToolRefusal,
    );
  });

  test("their yes writes it once, however often the turn runs, and a later yes writes nothing", async () => {
    const first = turn();
    await proposePlan({ ...hike, size: 8 }, first.ctx);
    const second = next(first.calls.drafts[0]);
    await confirmPlan({}, second.ctx);
    expect(second.calls.proposed[0]).toMatchObject({
      hostId: "person-1",
      title: "Sunday hike",
      city: "Vancouver",
      venue: "Lynn Canyon",
      meetPoint: "the cafe by the gate",
      startsAt: fromLocal({ year: 2026, month: 11, day: 22, hour: 9, minute: 0 }, TZ),
      capacity: 8,
    });
    // The same turn again: the same id, which the insert ignores (db.test.ts).
    const retry = next(second.calls.drafts[0]);
    await confirmPlan({}, retry.ctx);
    expect(retry.calls.proposed[0]?.id).toBe(second.calls.proposed[0]?.id);
    await expect(confirmPlan({}, next(second.calls.drafts[0], "SMturn3").ctx)).rejects.toThrow(
      ToolRefusal,
    );
  });

  test("a change replaces the draft: the old one can't be confirmed in that turn", async () => {
    const first = turn();
    await proposePlan(hike, first.ctx);
    const second = next(first.calls.drafts[0]);
    await proposePlan({ ...hike, starts_at: "2026-11-22T10:00" }, second.ctx);
    await expect(confirmPlan({}, second.ctx)).rejects.toThrow(ToolRefusal);
    // Another plan is another text: a retried turn that words it differently is read back again.
    expect(second.calls.drafts[0]?.id).not.toBe(first.calls.drafts[0]?.id);
    const again = turn();
    await proposePlan(hike, again.ctx);
    expect(again.calls.replies[0]?.key).toBe(first.calls.replies[0]?.key);
    await proposePlan({ ...hike, venue: "Lighthouse Park" }, again.ctx);
    expect(again.calls.replies[1]?.key).not.toBe(again.calls.replies[0]?.key);
  });

  test("a draft is dropped after a day, and once it would have started", async () => {
    const { ctx, calls } = turn();
    await proposePlan({ ...hike, starts_at: "2026-11-17T09:00" }, ctx);
    const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
    const [draft] = calls.drafts;
    expect(openDraft(draft, "SMturn2", at(18))).toBeDefined();
    expect(openDraft(draft, "SMturn2", at(19))).toBeUndefined(); // 9 am: started
    const later = draft && { ...draft, startsAt: at(100) };
    expect(openDraft(later, "SMturn2", at(24))).toBeDefined();
    expect(openDraft(later, "SMturn2", at(25))).toBeUndefined();
  });

  test.each([
    ["no place", { venue: null }, "Missing: venue"],
    ["no time or meeting point", { starts_at: null, meet_point: " " }, "starts_at, meet_point"],
    ["a home", { public_place: false }, "public places only"],
    ["a day only", { starts_at: "2026-11-22" }, "isn't a date and time"],
    ["a day that doesn't exist", { starts_at: "2026-11-31T09:00" }, "isn't a date and time"],
    ["the past", { starts_at: "2026-11-16T13:59" }, "in the past"],
    ["over 30 days out", { starts_at: "2026-12-17T09:00" }, "30 days"],
    ["for two", { size: 2 }, "groups of 3"],
    ["a crowd", { size: 500 }, "3 to 20"],
    ["a title too long", { title: "x".repeat(61) }, "title is 61"],
  ])("refused, with nothing sent or kept: %s", async (_name, change, why) => {
    const { ctx, calls } = turn();
    await expect(proposePlan({ ...hike, ...change }, ctx)).rejects.toThrow(why);
    expect(calls.replies).toEqual([]);
    expect(calls.drafts).toEqual([]);
  });
});

describe("find_company and propose_intro", () => {
  const PLAN = "22222222-2222-4222-8222-222222222222";
  const going: CompanyPlan = {
    id: PLAN,
    title: "5k run + coffee",
    venue: "Kits Beach",
    startsAt: THU_6PM,
    timezone: TZ,
    someone: true,
  };

  test("find_company lists their plans and whether someone may be free, never who", async () => {
    const { ctx } = turn({ company: [going] });
    const found = await findCompany({}, ctx);
    expect(found.plans).toEqual([
      {
        plan_id: PLAN,
        title: "5k run + coffee",
        when: "Thu 6pm",
        venue: "Kits Beach",
        someone_may_be_free: true,
      },
    ]);
    expect((await findCompany({}, turn().ctx)).note).toContain("no pass");
  });

  test("the public-place rule is the tool's shape: a plan and nothing else", () => {
    const tool = TOOLS.find((t) => t.name === "propose_intro");
    expect(tool?.strict).toBe(true);
    expect(tool?.input_schema).toEqual({
      type: "object",
      properties: { plan_id: { type: "string" } },
      required: ["plan_id"],
      additionalProperties: false,
    });
  });

  test("propose_intro saves one introduction for the turn and starts its workflow", async () => {
    const { ctx, calls } = turn();
    expect((await proposeIntro({ plan_id: PLAN }, ctx)).proposed).toBe(true);
    await proposeIntro({ plan_id: PLAN }, ctx); // the turn runs again
    const [first, second] = calls.intros;
    expect(first).toMatchObject({ personId: "person-1", planId: PLAN });
    expect(second?.id).toBe(first?.id);
    expect(first?.workflowId).toBe(`intro-${first?.id}`);
    expect(calls.started[0]).toEqual({
      workflowId: first?.workflowId,
      workflowType: "IntroWorkflow",
      taskQueue: TASK_QUEUE,
      args: [first?.id],
    });
  });

  test("nobody to ask reads the same whatever the reason, and starts nothing", async () => {
    const { ctx, calls } = turn({ introSaved: false });
    const out = await proposeIntro({ plan_id: PLAN }, ctx);
    expect(out).toEqual({
      proposed: false,
      note: "No one to ask for that plan right now. Say so plainly, and don't guess why.",
    });
    expect(calls.started).toEqual([]);
    // Something that isn't an id is refused before it reaches the database.
    await expect(proposeIntro({ plan_id: "my place, 5pm" }, ctx)).rejects.toThrow(ToolRefusal);
    expect(calls.intros).toHaveLength(1);
  });
});

describe("cant_make_it", () => {
  const yes = (passId: string, planId: string, title: string): ComingYes => ({
    passId,
    planId,
    title,
    startsAt: THU_6PM,
    timezone: TZ,
  });

  test("their one coming yes needs no plan_id: the workflow is told, then the pass is marked", async () => {
    const { ctx, calls } = turn({ yeses: [yes("p1", "plan-run", "5k run + coffee")] });
    expect(await cantMakeItTool({ plan_id: null }, ctx)).toMatchObject({
      done: true,
      plan: "5k run + coffee",
    });
    expect(calls.signals).toEqual([
      ["pass-p1", "cantMakeIt", []],
      ["session-plan-run", "cantMakeIt", ["p1"]],
    ]);
    expect(calls.db).toEqual(["cantMakeIt:p1"]);
  });

  test("with two, plan_id picks one; none or a wrong one is refused with the list", async () => {
    const two = [yes("p1", "plan-run", "5k run + coffee"), yes("p2", "plan-draw", "Life drawing")];
    const { ctx, calls } = turn({ yeses: two });
    await expect(cantMakeItTool({ plan_id: null }, ctx)).rejects.toThrow(/plan-run.*plan-draw/);
    await expect(cantMakeItTool({ plan_id: "plan-other" }, ctx)).rejects.toThrow(ToolRefusal);
    expect(calls.signals).toEqual([]);
    await cantMakeItTool({ plan_id: "plan-draw" }, ctx);
    expect(calls.db).toEqual(["cantMakeIt:p2"]);

    await expect(cantMakeItTool({ plan_id: null }, turn().ctx)).rejects.toThrow("haven't said yes");
  });

  test("a finished workflow still gets the pass marked", async () => {
    const { ctx, calls } = turn({ yeses: [yes("p1", "plan-run", "run")], signalled: false });
    expect(await cantMakeItTool({ plan_id: null }, ctx)).toMatchObject({ done: true });
    expect(calls.db).toEqual(["cantMakeIt:p1"]);
  });
});
