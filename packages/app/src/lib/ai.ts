import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { anthropicConfig } from "./config";
import { availabilitySlot, dayAndPart, fmtWhen, tzOf } from "./time";
import type { Candidate } from "./repo";
import type { EventRow } from "./types";

// The two places Claude does real work:
//  1. suggestMatches: given an event and everyone available, who is it a genuine fit for, and why.
//  2. interpretReply: what does a free-text reply mean ("yeah but can I bring a friend?").
// Both return structured JSON (guaranteed to match the schema), and both have a
// simple non-AI fallback, so the app still works with no API key.

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: anthropicConfig().apiKey });
  return client;
}

// ───────────────────────── matching

const MatchResult = z.object({
  matches: z.array(
    z.object({
      candidate: z.string().describe("The candidate's short id, e.g. c3"),
      fit: z.string().describe("One of: strong, good, maybe"),
      reason: z
        .string()
        .describe(
          "One sentence shown on their pass, written to them ('you'). Uses only their own words and the event. Under 25 words."
        ),
      note: z.string().describe("Private note for the organizer: why this fits, and any doubt."),
    })
  ),
  pairs: z.array(
    z.object({
      a: z.string().describe("Short id of the first person"),
      b: z.string().describe("Short id of the second person"),
      why: z.string().describe("Why these two would be comfortable walking in together"),
    })
  ),
});

export type Match = {
  person_id: string;
  fit: "strong" | "good" | "maybe";
  reason: string;
  note: string;
};
export type Pair = { a: string; b: string; why: string };
export type MatchOutcome = { matches: Match[]; pairs: Pair[]; engine: "claude" | "simple"; warning?: string };

const MATCH_SYSTEM = `You are the matching mind behind overlap, a personal agent that finds people the plans, groups and communities that fit them, then texts them a pass.

You get one event and a list of candidates. Each candidate described themselves in their own words when they signed up. Pick the people for whom this event is a genuine fit.

Rules:
- Quality over quantity. Include someone only if you can point to something specific they said. Returning few people, or none, is fine.
- Respect what they said about timing. The event's time slot is given; skip people whose availability clearly excludes it, unless they left availability empty.
- Respect format: someone who only wants one-on-one is a poor fit for a 40-person event.
- Respect distance: everyone given is in the event's city, but if their neighbourhood is far from the venue, lower the fit or skip.
- If they recently passed on something similar for a reason that applies here, skip them.
- "reason" goes on their pass. Write it to them, in second person, in one plain sentence under 25 words. Use only their own stated interests or words plus facts about the event. Warm and specific, never salesy: no exclamation marks, no emojis, no words like amazing, perfect, vibe, curated. Never mention or hint at anything about other people. We share fit, not facts.
- "note" is private for the organizer: the fit and any doubts, in a short phrase.
- fit: strong = clearly what they asked for; good = solid; maybe = plausible stretch.
- pairs: among the people you matched, suggest pairs of first-timers (events_attended = 0) who would likely be comfortable walking in together because they share interests. Each person appears in at most one pair. Pairs are optional.
- Return at most the requested limit, best fits first.`;

function stem(word: string) {
  return word.toLowerCase().replace(/[^a-z ]/g, "").replace(/(ing|s)$/, "");
}

function simpleMatches(event: EventRow, candidates: Candidate[], limit: number): MatchOutcome {
  const haystack = `${event.title} ${event.description ?? ""} ${event.tags.join(" ")} ${event.who_its_for ?? ""}`.toLowerCase();
  const tz = tzOf(event);
  const slot = availabilitySlot(event.starts_at, tz);
  const scored = candidates
    .map((c) => {
      const hits = c.interests.filter((i) => {
        const words = i.split(/[\s&/]+/).map(stem).filter((w) => w.length >= 3);
        return event.tags.some((t) => t.toLowerCase() === i.toLowerCase()) || words.some((w) => haystack.includes(w));
      });
      const aboutHit = (c.about ?? "")
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length >= 5)
        .some((w) => haystack.includes(stem(w)));
      const timeOk = c.availability.length === 0 || c.availability.includes(slot);
      const score = hits.length * 3 + (aboutHit ? 2 : 0) + (timeOk ? 2 : -3) + (c.neighborhood && c.neighborhood === event.neighborhood ? 1 : 0);
      return { c, hits, score, timeOk };
    })
    .filter((x) => (x.hits.length > 0 || x.score >= 4) && x.timeOk)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const matches: Match[] = scored.map(({ c, hits, score }) => ({
    person_id: c.id,
    fit: score >= 7 ? "strong" : score >= 5 ? "good" : "maybe",
    reason: `${hits.length ? `You said you're into ${hits[0].toLowerCase()}.` : "It lines up with what you told me."} This one is a ${dayAndPart(event.starts_at, tz)}${event.neighborhood ? ` in ${event.neighborhood}` : ""}.`,
    note: `Simple match: ${hits.join(", ") || "profile words"}; ${c.events_attended} past events.`,
  }));

  const firstTimers = scored.filter((x) => x.c.events_attended === 0).map((x) => x.c);
  const pairs: Pair[] = [];
  for (let i = 0; i + 1 < firstTimers.length; i += 2) {
    pairs.push({ a: firstTimers[i].id, b: firstTimers[i + 1].id, why: "Both first-timers" });
  }
  return { matches, pairs, engine: "simple" };
}

export async function suggestMatches(event: EventRow, candidates: Candidate[], limit: number): Promise<MatchOutcome> {
  if (!candidates.length) return { matches: [], pairs: [], engine: "simple" };
  const cfg = anthropicConfig();
  if (!cfg.enabled) return simpleMatches(event, candidates, limit);

  // Short ids ("c1") keep the prompt small and stop the model mangling UUIDs.
  const byShort = new Map<string, Candidate>();
  const people = candidates.slice(0, 300).map((c, i) => {
    const short = `c${i + 1}`;
    byShort.set(short, c);
    return {
      id: short,
      first_name: c.first_name,
      city: c.city,
      neighborhood: c.neighborhood,
      interests: c.interests,
      availability: c.availability,
      formats: c.formats,
      in_their_words: c.about,
      events_attended: c.events_attended,
      recently_passed_on: c.recent_passes,
    };
  });

  const payload = {
    limit,
    event: {
      title: event.title,
      description: event.description,
      tags: event.tags,
      when: fmtWhen(event.starts_at, tzOf(event)),
      time_slot: availabilitySlot(event.starts_at, tzOf(event)),
      where: [event.venue_name, event.neighborhood, event.city].filter(Boolean).join(", "),
      who_its_for: event.who_its_for,
      cost: event.cost,
      newcomer_spots: event.newcomer_spots,
    },
    candidates: people,
  };

  try {
    const res = await anthropic().messages.parse({
      model: cfg.model,
      max_tokens: 8000,
      system: MATCH_SYSTEM,
      messages: [{ role: "user", content: JSON.stringify(payload) }],
      output_config: { format: zodOutputFormat(MatchResult) },
    });
    const out = res.parsed_output;
    if (!out || res.stop_reason === "refusal") {
      return { ...simpleMatches(event, candidates, limit), warning: `Claude returned no result (${res.stop_reason}); used simple matching.` };
    }
    const seen = new Set<string>();
    const matches: Match[] = [];
    for (const m of out.matches) {
      const c = byShort.get(m.candidate.trim().toLowerCase());
      if (!c || seen.has(c.id)) continue;
      seen.add(c.id);
      const fit = pick(m.fit, ["strong", "good", "maybe"] as const, "maybe");
      matches.push({ person_id: c.id, fit, reason: m.reason.trim(), note: m.note.trim() });
      if (matches.length >= limit) break;
    }
    const used = new Set<string>();
    const pairs: Pair[] = [];
    for (const p of out.pairs) {
      const a = byShort.get(p.a.trim().toLowerCase());
      const b = byShort.get(p.b.trim().toLowerCase());
      if (!a || !b || a.id === b.id || used.has(a.id) || used.has(b.id) || !seen.has(a.id) || !seen.has(b.id)) continue;
      used.add(a.id);
      used.add(b.id);
      pairs.push({ a: a.id, b: b.id, why: p.why });
    }
    return { matches, pairs, engine: "claude" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[ai] matching failed", msg);
    return { ...simpleMatches(event, candidates, limit), warning: `Claude call failed (${msg.slice(0, 160)}); used simple matching.` };
  }
}

// ───────────────────────── reading replies

const ReplyResult = z.object({
  intent: z
    .string()
    .describe("One of: accept, decline, together, feedback, again, question, update_preferences, pause, other"),
  feedback: z.string().describe("One of: loved, ok, not_for_me, none"),
  summary: z.string().describe("A few words for the organizer, e.g. 'Accepts, asks if they can bring a friend'"),
  needs_human: z.boolean().describe("True if a person should read and answer this"),
  suggested_reply: z
    .string()
    .describe("A short reply in overlap's voice the organizer could send. Plain, warm, max 2 sentences, no emojis. Empty if none needed."),
});

const INTENTS = ["accept", "decline", "together", "feedback", "again", "question", "update_preferences", "pause", "other"] as const;
const FEEDBACKS = ["loved", "ok", "not_for_me", "none"] as const;

/** Models occasionally vary casing or add words ("Strong fit"); map back to the exact values we use. */
function pick<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  const v = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return allowed.find((a) => v === a) ?? allowed.find((a) => v.startsWith(a)) ?? fallback;
}

export type ReplyReading = {
  intent: (typeof INTENTS)[number];
  feedback: (typeof FEEDBACKS)[number];
  summary: string;
  needs_human: boolean;
  suggested_reply: string;
  engine: "claude";
};

const REPLY_SYSTEM = `You read text messages that members send to overlap, a personal agent that texts people passes to plans that fit them. Decide what the message means, given the context.

Intents: accept (they're going to the open pass), decline (not going), together (they want to walk in with another newcomer), feedback (about an event they went to; set feedback loved/ok/not_for_me), again (they want to go again), question (they ask something), update_preferences (they tell you new interests, times, or things to avoid), pause (they want fewer texts or a break, but did not say STOP), other.

Only choose accept or decline when there is an open pass in the context. Set needs_human true for questions, preference updates, anything sensitive, unclear or unsafe, and whenever the person might be upset. Never invent details about events or other people in suggested_reply.`;

export async function interpretReply(text: string, context: Record<string, unknown>): Promise<ReplyReading | null> {
  const cfg = anthropicConfig();
  if (!cfg.enabled) return null;
  try {
    const res = await anthropic().messages.parse({
      model: cfg.model,
      max_tokens: 1000,
      system: REPLY_SYSTEM,
      messages: [{ role: "user", content: JSON.stringify({ message: text, context }) }],
      output_config: { format: zodOutputFormat(ReplyResult) },
    });
    if (!res.parsed_output) return null;
    const r = res.parsed_output;
    return {
      intent: pick(r.intent, INTENTS, "other"),
      feedback: pick(r.feedback, FEEDBACKS, "none"),
      summary: r.summary,
      needs_human: r.needs_human,
      suggested_reply: r.suggested_reply,
      engine: "claude",
    };
  } catch (e) {
    console.error("[ai] reply reading failed", e instanceof Error ? e.message : e);
    return null;
  }
}
