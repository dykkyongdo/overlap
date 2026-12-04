// Obvious replies, read without the language model so they are free, instant and work when the
// model is down (design 0001, section 6, "Fast path first"). Only a whole message that is plainly
// one of these counts; anything else returns null and goes to the model.

export const QUICK_REPLIES = ["yes", "no", "stop", "start", "report", "block"] as const;
export type QuickReply = (typeof QUICK_REPLIES)[number];

const YES = new Set([
  "yes",
  "yep",
  "yeah",
  "yup",
  "sure",
  "in",
  "i'm in",
  "im in",
  "count me in",
  "sounds good",
  "yes please",
]);

const NO = new Set([
  "no",
  "nope",
  "nah",
  "can't",
  "cant",
  "cannot",
  "pass",
  "no thanks",
  "no thank you",
  "not this one",
  "not this time",
]);

// The stop and start lists mirror the carrier opt-out and opt-in keywords, plus ARRET, from
// decision 0023 (docs/decisions/0023-texting-in-canada.md). The exact carrier list has not been
// re-checked at Twilio's docs.
const STOP = new Set(["stop", "stopall", "unsubscribe", "cancel", "end", "quit", "arret", "arrêt"]);

const START = new Set(["start", "unstop"]);

const THUMBS_UP = /^\u{1F44D}[\u{1F3FB}-\u{1F3FF}]?$/u;
const THUMBS_DOWN = /^\u{1F44E}[\u{1F3FB}-\u{1F3FF}]?$/u;

/**
 * The quick reply a whole message is, or null. The caller decides whether a yes or no means
 * anything: it applies only when the member has exactly one open question (design 0001, section 6).
 */
export function readReply(text: string): QuickReply | null {
  const t = text
    .toLowerCase()
    .replace(/[’‘ʼ]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/^[\s!.,?;:"'“”]+|[\s!.,?;:"'“”]+$/g, "");
  if (YES.has(t) || THUMBS_UP.test(t)) return "yes";
  if (NO.has(t) || THUMBS_DOWN.test(t)) return "no";
  if (STOP.has(t)) return "stop";
  if (START.has(t)) return "start";
  // REPORT and BLOCK open a fixed conversation (reports.ts), never the model (decision 0018).
  if (t === "report" || t === "block") return t;
  return null;
}

/**
 * The option a whole message picks: "2", "#2", "2.", "2)" or "2!" (design 0005, section 6), or null. It
 * means a pick only while a list of options is open; the caller checks that.
 */
export function optionNumber(text: string): number | null {
  const m = /^\s*#?([1-3])\s*[.)!]?\s*$/.exec(text);
  return m ? Number(m[1]) : null;
}

/**
 * A new member confirming their number (design 0004, section 7): a quick yes, or a longer text
 * that opens with one ("yes it's me", "yep, that's my number"). Wider than readReply because the
 * only question open is the one the confirmation text asked.
 * ponytail: "yes but who is this?" confirms too; they typed yes, and STOP still works.
 */
export function confirmsNumber(text: string): boolean {
  return readReply(text) === "yes" || /^\W*(yes|yep|yeah|yup|sure)\b/i.test(text);
}

// ponytail: a word list, like the sensitive-word check (decision 0030): a floor, not a judge. A
// false alarm ("scared of heights") costs one kind fixed text and a report a person closes; a
// miss costs far more, so the list leans wide. The model's report_unsafe tool catches other
// wordings, when the model is up.
const UNSAFE = [
  "unsafe",
  "not safe",
  "don't feel safe",
  "dont feel safe",
  "in danger",
  "scared",
  "afraid",
  "frightened",
  "threatened",
  "threatening",
  "harass",
  "harassed",
  "harassing",
  "following me",
  "followed me",
  "stalking",
  "stalked",
  "assault",
  "assaulted",
  "attacked",
  "hurt me",
  "touched me",
  "grabbed me",
  "groped",
  "911",
];
const UNSAFE_PATTERN = new RegExp(`(?<![\\w'])(${UNSAFE.join("|")})(?![\\w'])`, "i");

/** True if a text says they feel unsafe, anywhere in it (decision 0029, item 4). */
export function feelsUnsafe(text: string): boolean {
  return UNSAFE_PATTERN.test(text.replace(/[’‘ʼ]/g, "'"));
}
