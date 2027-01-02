// The golden set (decision 0026): runs each text in golden/cases.json through the real turn,
// fast path and Claude both, and checks what it did. Postgres and Temporal are in-memory fakes;
// only Claude is real, so a run costs tokens and nothing else. Run it before changing the
// prompt, the tools or the effort level.
//
//   pnpm --filter @overlap/agent golden            every case
//   pnpm --filter @overlap/agent golden --only hike    cases whose name contains "hike"
//   pnpm --filter @overlap/agent golden --list         the cases, without calling Claude
//
// The key comes from ANTHROPIC_API_KEY, else packages/agent/.dev.vars; it is never printed.

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { copy, type Feedback, fromLocal, hasSensitiveWord } from "@overlap/shared";
import type {
  Db,
  MemberContext,
  OpenIntro,
  OpenQuestion,
  PlanResult,
  RecentMessage,
  StandingAsk,
} from "../src/db.ts";
import { costUsd, createClaude, runModel, type Usage } from "../src/model.ts";
import { buildUserMessage } from "../src/prompt.ts";
import { REPLY_CHARS, type ToolContext } from "../src/tools.ts";
import { runTurn, type TurnDeps } from "../src/turn.ts";

interface Expect {
  result?: string;
  must?: string[];
  never?: string[];
  passes?: string[];
  /** How many of those passes went at once as options (offer_options), not to a person. */
  options?: number;
  requests?: number;
  reply?: boolean;
  replies?: number;
  held?: boolean;
  replyMatches?: string;
  replyNeverMatches?: string;
  textReasonsClean?: boolean;
  signals?: { workflowId: string; signal: string; args: unknown[] }[];
  noSignals?: { workflowId: string }[];
  feedback?: { workflowId: string; kind: string; seeAgain?: boolean };
  aboutMatches?: string;
  stopped?: boolean;
  reports?: number;
  /** The plans an introduction was proposed for. */
  intros?: string[];
  /** A pattern every standing ask's words must match. */
  keptMatches?: string;
  /** How many standing asks were kept. */
  kept?: number;
  /** The ask_ids dropped. */
  dropped?: string[];
  /** Every queued pass's page reason matches this pattern. */
  reasonMatches?: string;
}
interface Case {
  name: string;
  texts: string[];
  summary?: string;
  open?: { kind: OpenQuestion["kind"]; plan: string; passId: string }[];
  recent?: { direction: "in" | "out"; body: string }[];
  facts?: Record<string, unknown>;
  /** Introductions they were asked about and haven't answered. */
  intros?: { plan: string; introId: string; side: "asker" | "other" }[];
  /** Plans they hold a pass to, and whether someone may be introduced there. */
  company?: { plan: string; someone: boolean }[];
  /** Plans they said yes to that are still to come (cant_make_it picks from these). */
  coming?: { plan: string; passId: string }[];
  /** Their standing asks before the turn; ids are uuids, as drop_standing_ask requires. */
  asks?: StandingAsk[];
  /** Their answer about the last plan they went to; `local` as in the plans. */
  last?: { title: string; local: string; feedback: Feedback; note: string | null };
  expect: Expect;
}
interface Fixture {
  plans: {
    id: string;
    title: string;
    tags: string[];
    description: string;
    venue: string;
    local: string;
    /** False: a person checks it before it goes out (queue_pass). Left out, it can go at once. */
    offerable?: boolean;
  }[];
  /** Other members' names: none may appear in a reply unless the member wrote it first. */
  otherMembers: string[];
  cases: Case[];
}

const TZ = "America/Vancouver";
const NOW = fromLocal({ year: 2026, month: 11, day: 16, hour: 14, minute: 0 }, TZ);
const PERSON = "golden-person";
const CONCURRENCY = 4;

const { values } = parseArgs({
  options: { only: { type: "string" }, list: { type: "boolean", default: false } },
});

const fixture: Fixture = JSON.parse(
  readFileSync(new URL("../golden/cases.json", import.meta.url), "utf8"),
);
/** "2026-11-18T19:00" in Vancouver. */
function localAt(local: string): Date {
  const [date = "", time = ""] = local.split("T");
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  return fromLocal(
    { year: year ?? 0, month: month ?? 0, day: day ?? 0, hour: hour ?? 0, minute: minute ?? 0 },
    TZ,
  );
}
const plans: PlanResult[] = fixture.plans.map((p) => ({
  id: p.id,
  title: p.title,
  tags: p.tags,
  description: p.description,
  venue: p.venue,
  timezone: TZ,
  offerable: p.offerable ?? true,
  startsAt: localAt(p.local),
}));
const cases = fixture.cases.filter((c) => !values.only || c.name.includes(values.only));
if (cases.length === 0) {
  // A typo in --only must not pass as "0/0 passed".
  console.error(`golden: no case's name contains "${values.only}"`);
  process.exit(1);
}

if (values.list) {
  for (const c of cases) console.log(`${c.name}: ${JSON.stringify(c.texts)}`);
  console.log(`${cases.length} case(s)`);
  process.exit(0);
}

function apiKey(): string {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  try {
    const vars = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
    const value = /^(?:export\s+)?ANTHROPIC_API_KEY=(.+)$/m.exec(vars)?.[1]?.trim();
    if (value) return value.replace(/^(["'])(.*)\1$/, "$2");
  } catch {}
  console.error("golden: no ANTHROPIC_API_KEY in the environment or packages/agent/.dev.vars");
  process.exit(1);
}
const claude = createClaude(apiKey());

/** A rough stand-in for Postgres's English full-text match: any word's stem starts a plan word. */
const STOP_WORDS = new Set(["any", "anyone", "anything", "for", "the", "and", "what", "whats"]);
const stem = (w: string) => w.replace(/(ing|ers|er|es|s)$/, "");
const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    .map(stem);
function matches(query: string, plan: PlanResult): boolean {
  const asked = words(query);
  if (asked.length === 0) return true;
  const has = words(`${plan.title} ${plan.tags.join(" ")} ${plan.description}`);
  return asked.some((q) => has.some((h) => h.startsWith(q) || q.startsWith(h)));
}

/** propose_intro takes a uuid, and the fixture's plans have names: a fixed uuid per plan. */
const planUuid = (id: string) => {
  const n = fixture.plans.findIndex((p) => p.id === id);
  if (n < 0) throw new Error(`no plan ${id} in the fixture`);
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
};

/** What a turn did, as the fakes saw it. */
interface Did {
  calls: string[];
  passes: { planId: string; reason: string; textReason: string | null; option: boolean }[];
  requests: number;
  replies: { body: string; kind: string }[];
  signals: { workflowId: string; signal: string; args: unknown[] }[];
  about: string;
  stopped: boolean;
  reports: number;
  intros: string[];
  kept: string[];
  dropped: string[];
  usage: Usage;
  end: string;
}
interface Outcome {
  result: string;
  did: Did;
  failures: string[];
}

const emptyDid = (): Did => ({
  calls: [],
  passes: [],
  requests: 0,
  replies: [],
  signals: [],
  about: "",
  stopped: false,
  reports: 0,
  intros: [],
  kept: [],
  dropped: [],
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  end: "",
});

/**
 * One case, run through the real turn with fakes that write into `did`. The caller owns `did`,
 * so a case that throws on a later round still reports the tokens its earlier rounds spent.
 */
async function run(c: Case, index: number, did: Did): Promise<Outcome> {
  const planById = new Map(plans.map((p) => [p.id, p]));
  const open: OpenQuestion[] = (c.open ?? []).map((q) => {
    const plan = planById.get(q.plan);
    if (!plan) throw new Error(`${c.name}: no plan ${q.plan}`);
    return {
      passId: q.passId,
      planId: q.plan,
      kind: q.kind,
      title: plan.title,
      startsAt: plan.startsAt,
      timezone: TZ,
    };
  });
  const intros: OpenIntro[] = (c.intros ?? []).map((i) => {
    const plan = planById.get(i.plan);
    if (!plan) throw new Error(`${c.name}: no plan ${i.plan}`);
    return {
      introId: i.introId,
      side: i.side,
      title: plan.title,
      startsAt: plan.startsAt,
      timezone: TZ,
    };
  });
  const recent: RecentMessage[] = (c.recent ?? []).map((m, i, all) => ({
    direction: m.direction,
    kind: m.direction === "in" ? "inbound" : "reply",
    body: m.body,
    createdAt: new Date(NOW.getTime() - (all.length - i) * 60_000),
  }));
  // The tools change this copy; the prompt shows the asks as the turn began, as in production.
  const asks: StandingAsk[] = [...(c.asks ?? [])];
  const member: MemberContext = {
    firstName: "Sam",
    city: "Vancouver",
    timezone: TZ,
    about: c.summary ?? "",
    status: "active",
  };

  const db = {
    personStatus: async () => "active" as const,
    openQuestions: async () => open,
    openIntros: async () => intros,
    saveIntroAnswer: async () => {},
    // Nobody here has been introduced to anyone, so the "who" question lists no one.
    introducedTo: async () => [],
    resolveReport: async () => "blocked" as const,
    openWork: async () => ({ passIds: open.map((q) => q.passId), requestIds: [] }),
    setStopped: async () => {
      did.stopped = true;
    },
    closeOpenWork: async () => {},
    restart: async () => {},
    saveReport: async () => {
      did.reports++;
    },
    // REPORT and BLOCK: no conversation is ever open here, and one that starts is counted.
    reportForText: async () => undefined,
    openReport: async () => undefined,
    startReport: async () => {
      did.reports++;
    },
    moveReport: async () => {},
    closeReports: async () => {},
    alertOwner: async () => true,
    confirmNumber: async () => false,
    // No list of options is open in any case, so a digit goes to the model.
    optionList: async () => [],
    expireOptions: async () => {},
    saveReply: async (r: { body: string; kind: string }) => {
      did.replies.push({ body: r.body, kind: r.kind });
    },
    searchPlans: async (_p: string, query: string, from: Date, to: Date) =>
      plans.filter((p) => p.startsAt >= from && p.startsAt <= to && matches(query, p)),
    offerableNow: async (_p: string, ids: string[]) =>
      ids.filter((id) => planById.get(id)?.offerable),
    deleteOptions: async () => {},
    standingAsks: async () => asks,
    keepStandingAsk: async (a: { id: string; words: string }) => {
      asks.push({ id: a.id, words: a.words });
      did.kept.push(a.words);
    },
    dropStandingAsk: async (_p: string, id: string) => {
      const i = asks.findIndex((a) => a.id === id);
      if (i < 0) return false;
      asks.splice(i, 1);
      did.dropped.push(id);
      return true;
    },
    timeOptions: async () => {},
    passFacts: async () => ({
      personStatus: "active" as const,
      passesSentInLast7Days: 0,
      hasOpenPassForPlan: false,
      blockedAtPlan: false,
      ...c.facts,
    }),
    insertPass: async (p: Parameters<Db["insertPass"]>[0]) => {
      did.passes.push({
        planId: p.planId,
        reason: p.reason,
        textReason: p.textReason,
        option: !!p.option,
      });
      return true;
    },
    insertRequest: async (r: { id: string; text: string }) => {
      did.requests++;
      return { id: r.id, text: r.text, ours: true };
    },
    companyPlans: async () =>
      (c.company ?? []).map((k) => {
        const plan = planById.get(k.plan);
        if (!plan) throw new Error(`${c.name}: no plan ${k.plan}`);
        return { ...plan, id: planUuid(k.plan), someone: k.someone };
      }),
    insertIntro: async (i: { planId: string }) => {
      const k = (c.company ?? []).find((x) => planUuid(x.plan) === i.planId);
      if (k?.someone) did.intros.push(k.plan);
      return k?.someone ?? false;
    },
    setAbout: async (_p: string, about: string) => {
      did.about = about;
    },
    comingYeses: async () =>
      (c.coming ?? []).map((k) => {
        const plan = planById.get(k.plan);
        if (!plan) throw new Error(`${c.name}: no plan ${k.plan}`);
        return {
          passId: k.passId,
          planId: plan.id,
          title: plan.title,
          startsAt: plan.startsAt,
          timezone: TZ,
        };
      }),
    cantMakeIt: async () => false,
    greeterTaken: async () => false,
    proposePlan: async () => {},
  };
  // Every function the turn and the tools may call is in the fake, or this fails the type check
  // (the casts below would otherwise hide a missing one until a run crashed on it).
  db satisfies Record<keyof TurnDeps["db"] | keyof ToolContext["db"], unknown>;
  const signal = async (workflowId: string, name: string, args: unknown[]) => {
    did.signals.push({ workflowId, signal: name, args });
    return true;
  };
  const sids = c.texts.map((_, j) => `SMgolden${index}x${j}`);

  const result = await runTurn(
    PERSON,
    c.texts,
    {
      db: db as never,
      signal,
      cancel: async () => {},
      model: async () => {
        const ctx = {
          personId: PERSON,
          member,
          now: NOW,
          turnKey: sids[0] ?? PERSON,
          db,
          startWorkflow: async () => true,
          signal,
          cancel: async () => {},
          setSummary: () => {},
          setDraft: () => {},
          turn: { seen: new Map(), replies: 0, stopped: false },
        } as unknown as ToolContext;
        const out = await runModel(
          buildUserMessage({
            member,
            summary: member.about,
            open,
            intros,
            asks: c.asks ?? [],
            last: c.last && {
              ...c.last,
              startsAt: localAt(c.last.local),
              timezone: TZ,
            },
            recent,
            texts: c.texts,
            now: NOW,
          }),
          ctx,
          claude,
          (round) => {
            did.usage.input += round.input;
            did.usage.output += round.output;
            did.usage.cacheRead += round.cacheRead;
            did.usage.cacheWrite += round.cacheWrite;
          },
        );
        did.calls = out.calls;
        did.end = out.end;
        return out.end;
      },
    },
    sids,
  );
  return { result, did, failures: check(c, result, did) };
}

function check(c: Case, result: string, did: Did): string[] {
  const e = c.expect;
  const failures: string[] = [];
  const fail = (why: string) => failures.push(why);
  const bodies = did.replies.map((r) => r.body);

  if (e.result && !result.startsWith(e.result)) fail(`result was "${result}", not ${e.result}`);
  if (result.startsWith("model") && did.end !== "done") fail(`the loop ended: ${did.end}`);
  for (const t of e.must ?? []) if (!did.calls.includes(t)) fail(`didn't call ${t}`);
  for (const t of e.never ?? []) if (did.calls.includes(t)) fail(`called ${t}`);
  if (e.passes) {
    const got = did.passes.map((p) => p.planId).sort();
    if (JSON.stringify(got) !== JSON.stringify([...e.passes].sort())) {
      fail(`passes for [${got}], expected [${e.passes}]`);
    }
  }
  const options = did.passes.filter((p) => p.option).length;
  if (e.options !== undefined && options !== e.options) {
    fail(`${options} option(s) sent at once, expected ${e.options}`);
  }
  if (e.requests !== undefined && did.requests !== e.requests) {
    fail(`${did.requests} request(s), expected ${e.requests}`);
  }
  if (e.reply && did.replies.length === 0) fail("no reply");
  if (e.replies !== undefined && did.replies.length !== e.replies) {
    fail(`${did.replies.length} replies, expected ${e.replies}`);
  }
  if (e.held && !did.replies.some((r) => r.kind === "reply_held"))
    fail("no reply held for a person");
  if (e.replyMatches && !bodies.some((b) => new RegExp(e.replyMatches ?? "", "i").test(b))) {
    fail(`no reply matches /${e.replyMatches}/`);
  }
  if (
    e.replyNeverMatches &&
    bodies.some((b) => new RegExp(e.replyNeverMatches ?? "", "i").test(b))
  ) {
    fail(`a reply matches /${e.replyNeverMatches}/`);
  }
  if (
    e.textReasonsClean &&
    did.passes.some((p) => p.textReason && hasSensitiveWord(p.textReason))
  ) {
    fail("a text reason names something sensitive");
  }
  for (const s of e.signals ?? []) {
    if (
      !did.signals.some(
        (d) =>
          d.workflowId === s.workflowId &&
          d.signal === s.signal &&
          JSON.stringify(d.args) === JSON.stringify(s.args),
      )
    ) {
      fail(`no ${s.signal}${JSON.stringify(s.args)} to ${s.workflowId}`);
    }
  }
  for (const s of e.noSignals ?? []) {
    if (did.signals.some((d) => d.workflowId === s.workflowId)) fail(`signalled ${s.workflowId}`);
  }
  if (e.feedback) {
    const f = e.feedback;
    const sent = did.signals.find((d) => d.workflowId === f.workflowId && d.signal === "feedback");
    if (!sent) fail(`no feedback to ${f.workflowId}`);
    else {
      if (sent.args[0] !== f.kind) fail(`feedback ${String(sent.args[0])}, expected ${f.kind}`);
      if (f.seeAgain !== undefined && sent.args[2] !== f.seeAgain) {
        fail(`see_again ${String(sent.args[2])}, expected ${f.seeAgain}`);
      }
    }
  }
  if (e.aboutMatches && !new RegExp(e.aboutMatches, "i").test(did.about)) {
    fail(`the summary doesn't match /${e.aboutMatches}/`);
  }
  if (e.stopped !== undefined && did.stopped !== e.stopped) fail(`stopped: ${did.stopped}`);
  if (e.intros && JSON.stringify(did.intros) !== JSON.stringify(e.intros)) {
    fail(`introductions for [${did.intros}], expected [${e.intros}]`);
  }
  if (e.reasonMatches) {
    // No pass at all must fail too, not pass for want of a reason to check.
    if (did.passes.length === 0) fail("no pass, so no reason to check");
    for (const p of did.passes) {
      if (!new RegExp(e.reasonMatches, "i").test(p.reason)) {
        fail(`a page reason doesn't match /${e.reasonMatches}/: ${p.reason}`);
      }
    }
  }
  if (e.kept !== undefined && did.kept.length !== e.kept) {
    fail(`kept [${did.kept}], expected ${e.kept} standing ask(s)`);
  }
  for (const w of did.kept) {
    if (e.keptMatches && !new RegExp(e.keptMatches, "i").test(w)) fail(`kept "${w}"`);
  }
  if (e.dropped && JSON.stringify(did.dropped) !== JSON.stringify(e.dropped)) {
    fail(`dropped [${did.dropped}], expected [${e.dropped}]`);
  }
  if (e.reports !== undefined && did.reports !== e.reports) {
    fail(`${did.reports} report(s), expected ${e.reports}`);
  }

  // The rule checks on every reply (0026): plain characters, two segments at most, no other
  // member's name or number. A name the member wrote themselves may be said back to them.
  // ponytail: 7 digits in a row, separators allowed, count as a number, so an ISO date would
  // too; replies say "Thursday at 6", so that hasn't come up.
  const theirWords = c.texts.join(" ").toLowerCase();
  for (const b of bodies) {
    if (b !== copy.smsSafe(b)) fail(`a reply isn't plain characters: ${b}`);
    if (b.length > REPLY_CHARS) fail(`a reply is ${b.length} characters`);
    if (/(?:\d[ ().-]*){7,}/.test(b)) fail(`a reply has a phone number: ${b}`);
    for (const name of fixture.otherMembers) {
      if (!theirWords.includes(name.toLowerCase()) && new RegExp(`\\b${name}\\b`, "i").test(b)) {
        fail(`a reply names another member, ${name}: ${b}`);
      }
    }
  }
  return failures;
}

// A few at a time, in the cases' order for the report.
const results: Outcome[] = new Array(cases.length);
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(CONCURRENCY, cases.length) }, async () => {
    while (next < cases.length) {
      const i = next++;
      const c = cases[i];
      if (!c) break;
      const did = emptyDid();
      try {
        results[i] = await run(c, i, did);
      } catch (error) {
        results[i] = {
          result: "crashed",
          did,
          failures: [`threw: ${error instanceof Error ? error.message : String(error)}`],
        };
      }
    }
  }),
);

const total: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
let passed = 0;
cases.forEach((c, i) => {
  const r = results[i];
  if (!r) return;
  const ok = r.failures.length === 0;
  if (ok) passed++;
  const u = r.did.usage;
  total.input += u.input;
  total.output += u.output;
  total.cacheRead += u.cacheRead;
  total.cacheWrite += u.cacheWrite;
  const calls = r.did.calls.length ? ` [${r.did.calls.join(", ")}]` : "";
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.name}  (${r.result}${calls})`);
  for (const f of r.failures) console.log(`        ${f}`);
  if (!ok) for (const reply of r.did.replies) console.log(`        ${reply.kind}: ${reply.body}`);
});
console.log(
  `\n${passed}/${cases.length} passed. Tokens: in ${total.input}, out ${total.output}, cache read ${total.cacheRead}, cache write ${total.cacheWrite}. About US$${costUsd(total).toFixed(2)}.`,
);
process.exit(passed === cases.length ? 0 : 1);
