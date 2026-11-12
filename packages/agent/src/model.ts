// The agent's turn with Claude (design 0001, section 6; decision 0019): one short conversation
// per turn, a manual tool loop, and the server's checks in tools.ts on every call. The request
// itself is in createClaude, so tests pass a scripted fake and never call the API.

import Anthropic from "@anthropic-ai/sdk";
import { copy } from "@overlap/shared";
import type { Db } from "./db.ts";
import { SYSTEM } from "./prompt.ts";
import { HANDLERS, TOOLS, type ToolContext, ToolRefusal } from "./tools.ts";

type Message = Anthropic.Beta.BetaMessage;
type MessageParam = Anthropic.Beta.BetaMessageParam;

/** One request to Claude with this turn's messages so far. Everything else is fixed. */
export type Claude = (messages: MessageParam[]) => Promise<Message>;

/** A turn never asks Claude more than this many times; a loop that won't end is stopped. */
const MAX_ROUNDS = 6;

/**
 * Output tokens per answer. A turn's answer is a few tool calls and a text of 320 characters at
 * most, far below this; the room is for thinking. [I]: not measured yet (iteration 7 logs it).
 */
const MAX_OUTPUT_TOKENS = 16_000;

/** Tokens over the whole turn, every round added up, for the cost log and cap (iteration 8). */
export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/**
 * Opus 5.5, US$ per million tokens. Input, output and cache read are 0019's [S]; a 5-minute
 * cache write at 1.25 times input is Anthropic's pricing page [S], not in a decision.
 */
const PRICE = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 };

/**
 * What tokens cost, in US dollars. ponytail: priced as Opus 5.5 even when a refusal ran on the
 * fallback model, whose price differs; refusals are rare, and the cap only needs to be close.
 */
export function costUsd(u: Usage): number {
  return (
    (u.input * PRICE.input +
      u.output * PRICE.output +
      u.cacheRead * PRICE.cacheRead +
      u.cacheWrite * PRICE.cacheWrite) /
    1_000_000
  );
}

/** A member's monthly Claude spend: flagged for a person at US$2, stopped at US$5 (0026). */
const FLAG_USD = 2;
const CAP_USD = 5;

export function capStatus(spentUsd: number): "ok" | "flag" | "over" {
  if (spentUsd >= CAP_USD) return "over";
  return spentUsd >= FLAG_USD ? "flag" : "ok";
}

/**
 * The start of this month, in UTC. ponytail: a UTC month, not the member's own; the cap moves
 * by a few hours at month end, which doesn't matter at US$5.
 */
export function monthStart(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
}

/**
 * Before a Claude turn: over the cap, the member is told once a month that a person will reply,
 * and Claude isn't called; their texts stay in `messages` for that person (0026). Returns the
 * turn's log line when it stops the turn, else null. The fast path runs before this, so STOP,
 * START and "felt unsafe" always work.
 *
 * Checked once per turn, not per round: a member just under the cap can go over by one turn,
 * about US$0.03 (iteration 7's run). ponytail: the admin's flag at US$2 and the inbox of waiting
 * texts are a log line until the admin exists (research/backlog.md).
 */
export async function capGate(
  personId: string,
  spentUsd: number,
  now: Date,
  db: Pick<Db, "saveReply">,
): Promise<string | null> {
  const status = capStatus(spentUsd);
  const spent = `US$${spentUsd.toFixed(2)} this month`;
  if (status === "flag") console.warn(`COST: ${personId} at ${spent}`);
  if (status !== "over") return null;
  console.warn(
    `COST: ${personId} is over US$${CAP_USD} at ${spent}; their texts wait for a person`,
  );
  const month = new Date(monthStart(now)).toISOString().slice(0, 7);
  await db.saveReply({
    personId,
    body: copy.personWillReply(),
    kind: "reply",
    key: `cap:${personId}:${month}`,
  });
  return `over the cap (${spent})`;
}

export interface ModelResult {
  /** Why the loop ended. Only `done` means Claude finished on its own. */
  end: "done" | "refused" | "max_tokens" | "round cap" | "unexpected stop";
  /** The tools called, in order, for the turn's log line (never their inputs). */
  calls: string[];
  usage: Usage;
}

/**
 * Claude Opus 5.5 at low effort (0019). Thinking is always on for this model and is left to
 * effort; tool_choice is auto, since forcing a tool is refused. The system prompt and tools are
 * one cached prefix, the same for every member. A second, automatic breakpoint caches the turn's
 * conversation so far, so each later round reads the earlier ones instead of paying for them
 * again. A refusal is re-run on Anthropic's chosen fallback model, server side.
 */
export function createClaude(apiKey: string): Claude {
  const client = new Anthropic({ apiKey });
  // The tool list is `as const` for its tests; the SDK wants its own mutable type.
  const tools = TOOLS as unknown as Anthropic.Beta.BetaTool[];
  return (messages) =>
    client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: MAX_OUTPUT_TOKENS,
      output_config: { effort: "low" },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      cache_control: { type: "ephemeral" },
      tools,
      tool_choice: { type: "auto" },
      messages,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
}

/**
 * Runs the loop: ask, run each tool call through its handler, hand the results back, until
 * Claude ends the turn. A ToolRefusal goes back as an error result for Claude to fix; any other
 * error fails the turn, and the alarm runs it again. A rerun makes the same writes only where
 * the model makes the same choices: the same plan gives the same pass, and the nth reply keeps
 * the first run's words. A rerun that picks another plan queues a second pass; both wait for a
 * person in M4, who sees them side by side.
 *
 * Whatever the end, earlier rounds' tools have run: `calls` says which, so the caller never
 * sends a second reply after a refusal.
 */
export async function runModel(
  userMessage: string,
  ctx: ToolContext,
  claude: Claude,
  /** Called after every round with that round's tokens, so a turn that throws still counts. */
  onUsage: (round: Usage) => void = () => {},
): Promise<ModelResult> {
  const messages: MessageParam[] = [{ role: "user", content: userMessage }];
  const calls: string[] = [];
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const response = await claude(messages);
    const spent: Usage = {
      input: response.usage.input_tokens,
      output: response.usage.output_tokens,
      cacheRead: response.usage.cache_read_input_tokens ?? 0,
      cacheWrite: response.usage.cache_creation_input_tokens ?? 0,
    };
    onUsage(spent);
    usage.input += spent.input;
    usage.output += spent.output;
    usage.cacheRead += spent.cacheRead;
    usage.cacheWrite += spent.cacheWrite;

    // Checked before anything in the content is used: a refusal or a cut-off answer does nothing.
    if (response.stop_reason === "refusal") return { end: "refused", calls, usage };
    if (response.stop_reason === "max_tokens") return { end: "max_tokens", calls, usage };

    const uses = response.content.filter(
      (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use",
    );
    if (uses.length === 0) {
      // Only end_turn is Claude finishing. pause_turn and stop_sequence can't happen here (no
      // server tools, no stop sequences); if one does, the turn says so instead of "done".
      return {
        end: response.stop_reason === "end_turn" ? "done" : "unexpected stop",
        calls,
        usage,
      };
    }

    // The whole content goes back, thinking blocks included, unchanged (preserved thinking).
    messages.push({ role: "assistant", content: response.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    // One at a time, in order: tools write, and a later call may depend on an earlier one
    // (search_plans before queue_pass).
    for (const use of uses) {
      calls.push(use.name);
      results.push(await runTool(use, ctx));
    }
    // All results in one message, as the API expects.
    messages.push({ role: "user", content: results });
  }
  return { end: "round cap", calls, usage };
}

async function runTool(
  use: Anthropic.Beta.BetaToolUseBlock,
  ctx: ToolContext,
): Promise<Anthropic.Beta.BetaToolResultBlockParam> {
  // Own keys only: a name like "constructor" must not find Object.prototype's.
  const handler = Object.hasOwn(HANDLERS, use.name) ? HANDLERS[use.name] : undefined;
  if (!handler) {
    return { type: "tool_result", tool_use_id: use.id, is_error: true, content: "No such tool." };
  }
  try {
    // `as never` skips TypeScript's check of input against each handler: the strict schemas in
    // TOOLS are the guard, since the API only sends input that matches them.
    const result = await handler(use.input as never, ctx);
    return { type: "tool_result", tool_use_id: use.id, content: JSON.stringify(result) };
  } catch (error) {
    if (!(error instanceof ToolRefusal)) throw error;
    return { type: "tool_result", tool_use_id: use.id, is_error: true, content: error.message };
  }
}
