// Obvious replies, read without the language model so they are free, instant and work when the
// model is down (design 0001, section 6, "Fast path first"). Only a whole message that is plainly
// one of these counts; anything else returns null and goes to the model.

export const QUICK_REPLIES = ["yes", "no", "stop", "start"] as const;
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
  return null;
}
