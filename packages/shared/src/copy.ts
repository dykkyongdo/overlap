// Every text a member gets in slice 1, in one place ("one place for words").
// The voice is a friend's, never SMS marketing: no reply codes, any reply works (design 0001,
// section 8). Only a pass ends with who it's from and how to stop; replies in a conversation the
// member started don't (decision 0023).

import type { Plan } from "./types.ts";

/**
 * Plain characters only. One curly quote or long dash switches a text to UCS-2 encoding, which
 * cuts a segment from 160 characters to 70 and roughly triples the cost.
 */
export function smsSafe(text: string): string {
  return (
    text
      .replace(/[‘’ʼ]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[–—]/g, "-")
      .replace(/…/g, "...")
      .replace(/ /g, " ")
      // Keep only the GSM-7 basic set's printable characters (ASCII plus a few accented letters).
      // biome-ignore lint/suspicious/noControlCharactersInRegex: the range is deliberate
      .replace(/[^\x00-\x7F£¥èéùìòÇØøÅåÄÖÑÜäöñüàß¿¡]/g, "")
      .replace(/[ \t]+/g, " ")
      .trim()
  );
}

/** "Thu 6pm", "Sat 10:30am": short, in the plan's time zone. */
export function when(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const minute = get("minute");
  const ampm = get("dayPeriod")
    .toLowerCase()
    .replace(/[^apm]/g, "");
  return `${get("weekday")} ${get("hour")}${minute === "00" ? "" : `:${minute}`}${ampm}`;
}

/** The time only ("6pm"), for "tomorrow 6pm". */
function timeOnly(instant: Date, timeZone: string): string {
  return when(instant, timeZone).split(" ")[1] ?? "";
}

export const onIt = () => smsSafe("On it. I'll text you when I find something that fits.");

export const nothingYet = (forWhen: string) =>
  smsSafe(`Nothing for ${forWhen} yet. I'll keep an eye out.`);

export const requestExpired = (forWhen: string) =>
  smsSafe(`Nothing came up for ${forWhen}. Want me to keep an eye out next week?`);

/** Ends every pass: who it's from and how to stop (decision 0023). */
export const SIGN_OFF = "overlap. STOP to stop texts";

/**
 * The pass itself. `reason` is written to them, in their own words, and ends with a period.
 * `lastTimeInvited`: people who came to the series' last session have been sent theirs. It says
 * invited, never who, how many, or that anyone said yes (rule 1; 0037), and takes the text to
 * two segments, which a pass may have (0023).
 */
export const passOffer = (plan: Plan, reason: string, lastTimeInvited = false) =>
  smsSafe(
    `${when(plan.startsAt, plan.timezone)}, ${plan.title} at ${plan.venue}. ${reason}${lastTimeInvited ? " People from last time are invited." : ""} Want in?\n${SIGN_OFF}`,
  );

/** One line of text, cut to `max` characters. */
const cut = (text: string, max: number) => {
  const t = smsSafe(text).replace(/\s+/g, " ");
  return t.length > max ? `${t.slice(0, max - 3).trimEnd()}...` : t;
};

/** "Sat Nov 21 7pm": with the date, since a search looks two weeks ahead and has two Saturdays. */
function dated(instant: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" });
  const [weekday, time] = when(instant, timeZone).split(" ");
  return `${weekday} ${day.format(instant)} ${time}`;
}

/**
 * Plans that answer a member's question, sent at once (design 0005, section 6). The server
 * writes it from the plans' own facts, so nothing the model wrote about a plan goes out unread.
 * Numbered in the order given. No reason (design 0005, section 10) and no stop line, since it
 * answers their own text (0023). Three long plans still fit in two segments (306 characters).
 * ponytail: a venue's first part only ("Central Library", not its room and street), so three fit.
 */
export const options = (plans: Pick<Plan, "title" | "venue" | "startsAt" | "timezone">[]) => {
  const line = (p: (typeof plans)[number]) =>
    [cut(p.title, 36), dated(p.startsAt, p.timezone), cut(p.venue.split(",")[0] ?? "", 29)]
      .filter(Boolean)
      .join(", ");
  const [only] = plans;
  if (plans.length === 1 && only) return smsSafe(`${line(only)}. Want in?`);
  return smsSafe(
    `${plans.map((p, i) => `${i + 1}) ${line(p)}`).join("\n")}\nWant one? Send its number.`,
  );
};

/**
 * A plan a member wants to start, read back before it is saved (design 0006, section 8), so they
 * agree to what the server stored, not to what the model says it stored. Two segments at most:
 * the agent's propose_plan caps each field.
 */
export const planReadBack = (
  plan: Pick<Plan, "title" | "venue" | "meetPoint" | "startsAt" | "timezone" | "capacity">,
) =>
  smsSafe(
    `So that's ${plan.title}, ${dated(plan.startsAt, plan.timezone)} at ${plan.venue}. Meet at ${plan.meetPoint}.${plan.capacity ? ` Up to ${plan.capacity} people, you included.` : ""} Did I get that right?`,
  );

/** The reason on a pass found for an open request: their own words, cut to fit one text. */
export const reasonFromRequest = (request: string) => {
  const words = smsSafe(request);
  return smsSafe(
    `You asked: "${words.length > 60 ? `${words.slice(0, 57).trimEnd()}...` : words}"`,
  );
};

/** The reason on a plan found for a standing ask (design 0005, section 7): what they asked about. */
export const reasonFromAsk = (words: string) =>
  smsSafe(`You asked me to tell you about ${cut(words, 40)}.`);

/** A hosted session's pass from Tuesday's matching: their own words from sign-up (design 0006). */
export const reasonFromAbout = (about: string) => smsSafe(`You said: "${cut(about, 60)}"`);

/** The next session for someone who came to the last one and said it went well (0037, item 4). */
export const reasonCameLastTime = () => smsSafe("You came last time and said it went well.");

/** The text's reason when their words from sign-up name something sensitive (decision 0030). */
export const reasonMightSuit = () => smsSafe("I thought this might suit you.");

/** The text's reason when their request names something sensitive (decision 0030). */
export const reasonKeptLooking = () => smsSafe("You asked me to keep an eye out for this.");

/** Where people find each other: an imported plan has no meeting point, so its venue (design 0005). */
const meetAt = (plan: Plan) => plan.meetPoint.trim() || plan.venue;

/**
 * After a yes. `share` is the forwarded link (decision 0035, item 4), left out while the web's
 * address isn't set; it shows the plan's facts only, never who sent it.
 */
export const youreIn = (plan: Plan, share?: string) =>
  smsSafe(
    `You're in. See you ${when(plan.startsAt, plan.timezone)} at ${meetAt(plan)}.${share ? ` Going with a friend? Send them this: ${share}` : ""}`,
  );

export const noWorries = () => smsSafe("No worries. I'll keep looking.");

/** A yes after the plan filled up (design 0006, section 6). */
export const itsFull = () =>
  smsSafe("Sorry, that one filled up before your yes came in. I'll keep looking.");

// An introduction (decision 0024; design 0004, section 8). ponytail: draft wording.

/**
 * The offer each of the two gets: no name and nothing about the other member (0024, rule 1),
 * and the plan by its place and time, never its title (decision 0030). The member who asked for
 * company gets it as an answer; the other didn't ask, so theirs ends like a pass (0023).
 */
export const introOffer = (plan: Plan, asked: boolean) =>
  smsSafe(
    `Someone else is going to ${plan.venue} ${when(plan.startsAt, plan.timezone)} too. Want to walk in together? If you both say yes, I'll share first names.${asked ? "" : `\n${SIGN_OFF}`}`,
  );

/** Both said yes: the other's first name and the plan's meeting point, and nothing else. */
export const introduced = (plan: Plan, firstName: string) =>
  smsSafe(
    `You're walking in with ${firstName}. Meet at ${meetAt(plan)}, ${when(plan.startsAt, plan.timezone)}.`,
  );

/**
 * To someone who said yes when it didn't happen. The same words whether the other said no,
 * never answered, or the two are now kept apart, so it tells them nothing about the other.
 */
export const introOff = (plan: Plan) =>
  smsSafe(
    `No one to walk in with for ${when(plan.startsAt, plan.timezone)} this time. The plan itself hasn't changed.`,
  );

/**
 * To a yes, at once: the workflow says nothing until both have answered, which can be two days.
 * The same words whether or not the other has answered yet.
 */
export const introYes = () => smsSafe("Got it. I'll text you as soon as I know.");

/** To the one who said no. */
export const introDeclined = () => smsSafe("No worries. The plan itself hasn't changed.");

/** A question, so they say if they can't make it (decision 0025). */
export const reminder = (plan: Plan) =>
  smsSafe(
    `Still on for tomorrow? ${timeOnly(plan.startsAt, plan.timezone)}, ${plan.title}, meet at ${meetAt(plan)}.`,
  );

/** Asked the day before a hosted session, one member at a time (design 0006, section 6). */
export const greeterAsk = (plan: Plan) =>
  smsSafe(
    `Would you get to ${plan.title} 10 minutes early tomorrow and say hi as people arrive? I'll tell you who's coming.`,
  );

/** The greeter's yes: the first names of everyone else with a yes, and nothing more (0037). */
export const greeterNames = (firstName: string, names: string[]) =>
  smsSafe(
    names.length
      ? `Thanks, ${firstName}. Coming so far: ${names.join(", ")}.`
      : `Thanks, ${firstName}. Nobody else has said yes yet; I'll tell you who's coming on the day.`,
  );

/** A no to greeting: they're still coming. */
export const greeterNo = () => smsSafe("No problem, thanks for letting me know. See you there.");

/** A yes to greeting after someone else said yes first. */
export const greeterTaken = () =>
  smsSafe("Thanks! Someone's already greeting this time. See you there.");

const day = (today: boolean) => (today ? "today" : "tomorrow");

/** The morning of a hosted session, or the evening before an early one (design 0006). */
export const stillIn = (plan: Plan, today: boolean) =>
  smsSafe(`Still in for ${plan.title} ${day(today)} at ${timeOnly(plan.startsAt, plan.timezone)}?`);

/** Their answer to "still in?". A no lets their place go, as "can't make it" does. */
export const stillInYes = () => smsSafe("Great, see you there.");
export const stillInNo = () => smsSafe("Thanks for letting me know. I've let your place go.");

/**
 * Too few still in: it's off, with one other plan that fits if there is one (design 0006). The
 * other plan is named, not offered: a text back reaches the agent, which can offer it.
 */
export const callOff = (
  plan: Plan,
  today: boolean,
  other?: Pick<Plan, "title" | "venue" | "startsAt" | "timezone">,
) =>
  smsSafe(
    `Sorry, ${day(today)}'s ${plan.title} is off: too few could make it. ${
      other
        ? `${other.title} is on ${when(other.startsAt, other.timezone)} at ${other.venue}. Text me if you'd like to go.`
        : "Text me what you feel like doing and I'll look."
    }`,
  );

/** The greeter at the call: how many are still in, counting them, and the others' first names. */
export const headcount = (plan: Plan, count: number, names: string[]) =>
  smsSafe(
    `${count} still in${names.length ? `: ${names.join(", ")}` : ""}. Meet at ${meetAt(plan)}.`,
  );

/** One text, two questions: how it went, and whether they'd see anyone again (decision 0025). */
export const followUp = (plan: Plan) =>
  smsSafe(`How was yesterday's ${plan.title}? Want to see any of them again?`);

export const thanksForTelling = () =>
  smsSafe("Thanks for telling me. It helps me find the next one.");

/**
 * Fixed words, sent without the model, the moment a member says they feel unsafe (decision
 * 0029, item 4). ponytail: draft wording; the lawyer's session settles it before launch (0029).
 */
export const feltUnsafe = () =>
  smsSafe(
    "If you're in danger right now, call 911. overlap isn't an emergency service. A person from overlap will read this and get back to you today.",
  );

/**
 * Once a month at most, to a member over the monthly cost cap: their texts now wait for a
 * person (decision 0026). ponytail: draft wording.
 */
export const personWillReply = () =>
  smsSafe("Got it. A person from overlap will read your texts and get back to you.");

/**
 * To the owner's phone, never a member's (design 0004, section 5). It says a report is waiting
 * and nothing else: no name, no number, none of the member's words.
 */
export const ownerAlertUnsafe = () =>
  smsSafe("overlap: a member says they feel unsafe. A report is waiting for you.");

// REPORT and BLOCK (decision 0018; design 0004, section 5): fixed words, sent without the model.
// The numbers are a shortcut, not a code: any other answer is filed in the member's own words.
// ponytail: draft wording, like feltUnsafe; the lawyer's session reads these too.
export const reportCategory = () =>
  smsSafe(
    "What happened? 1 made me uncomfortable, 2 harassment, 3 didn't show, 4 felt unsafe, 5 something else. Send a number, or tell me in your own words.",
  );

/**
 * Someone overlap introduced the member to, as the "who" question offers them (design 0004,
 * section 5): the first name they already know, and the plan by its place and time.
 */
export type Introduced = Pick<Plan, "venue" | "startsAt" | "timezone"> & { firstName: string };

/** "1 Sam (Kits Beach, Thu 6pm), 2 Bo (...)". The number is what they send back. */
const numbered = (people: Introduced[]) =>
  people
    .map((p, i) => `${i + 1} ${p.firstName} (${p.venue}, ${when(p.startsAt, p.timezone)})`)
    .join(", ");

export const reportWho = (introduced: Introduced[] = []) =>
  smsSafe(
    introduced.length
      ? `Who was it? ${numbered(introduced)}. Send the number, or tell me which plan it was and who in your own words.`
      : "Which plan was it, and who? A name or what they looked like is fine.",
  );

export const blockWho = (introduced: Introduced[] = []) =>
  smsSafe(
    introduced.length
      ? `Okay. Who should I keep you apart from? ${numbered(introduced)}. Send the number, or tell me who and which plan.`
      : "Okay. Who should I keep you apart from, and which plan was it? A name or what they looked like is fine.",
  );

export const reportThanks = () =>
  smsSafe("Thanks for telling me. A person from overlap will read this and text you back.");

export const stopped = () =>
  smsSafe("Okay, I'll stop texting you. Text START if you ever want me back.");

/**
 * The one text a sign-up sends, to a number nobody has confirmed yet (design 0003, round 2;
 * decision 0023): who it is, what to reply, and how to stop. At most one a day per number.
 */
export const confirmNumber = (firstName: string) =>
  smsSafe(
    `overlap: Hi ${firstName}, this is your agent. Reply YES to confirm this is your number. Reply STOP to stop.`,
  );

/**
 * The answer to a new member's YES (design 0003, round 2). No stop line: it answers their own
 * text (decision 0023). It says when passes come (decision 0029).
 * ponytail: written for before launch; the words change the day Vancouver opens.
 */
export const welcome = (firstName: string) =>
  smsSafe(
    `You're in, ${firstName}. Vancouver isn't open yet. I'll text you the day it is. After that, passes come Tuesdays around 6pm, two a week at most. Text me any time.`,
  );
