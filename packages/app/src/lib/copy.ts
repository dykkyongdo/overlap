import { appUrl } from "./config";
import { fmtTime as fmtTimeIn, fmtWhen as fmtWhenIn, tzOf } from "./time";
import type { EventRow, Person } from "./types";

// Every text overlap sends, in one place, so the voice stays consistent.
// Voice: plain, warm, short. No hype, no emojis. "Nothing you need to do right now."
//
// Keep texts in plain characters: one curly apostrophe or em dash switches the
// whole SMS to a format that fits 70 characters per segment instead of 160,
// which roughly triples the cost. smsSafe() below cleans that up automatically.

export function smsSafe(text: string): string {
  return text
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x00-\x7F\u00A3\u00A5\u00E8\u00E9\u00F9\u00EC\u00F2\u00C7\u00D8\u00F8\u00C5\u00E5\u00C4\u00D6\u00D1\u00DC\u00E4\u00F6\u00F1\u00FC\u00E0\u00A7\u00BF\u00A1]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export const passUrl = (token: string) => `${appUrl()}/p/${token}`;

const place = (e: EventRow) => e.venue_name || e.neighborhood || "";
// Times are always written in the event's own time zone.
const fmtWhen = (d: Date, e: EventRow) => fmtWhenIn(d, tzOf(e));
const fmtTime = (d: Date, e: EventRow) => fmtTimeIn(d, tzOf(e));

export const sms = {
  welcome: (p: Person) =>
    `overlap: Hi ${p.first_name}, you're in. I'll text you when something fits what you're into, a couple of times a week at most. Nothing you need to do right now. Reply STOP to opt out, HELP for help.`,

  welcomeBack: (p: Person) =>
    `overlap: Welcome back, ${p.first_name}. I've updated what you're into and I'll text when something fits. Reply STOP to opt out.`,

  pass: (p: Person, e: EventRow, reason: string, token: string) =>
    `${p.first_name}, found one for you: ${e.title}, ${fmtWhen(e.starts_at, e)}${place(e) ? ` at ${place(e)}` : ""}. ${reason}\n\nYour pass: ${passUrl(token)}\nReply IN or PASS.`,

  accepted: (e: EventRow) =>
    `You're in: ${e.title}, ${fmtWhen(e.starts_at, e)}${place(e) ? `, ${place(e)}` : ""}. I'll text the day before. Want to walk in with someone else who's new? Reply TOGETHER.`,

  acceptedTogether: (e: EventRow) =>
    `You're in: ${e.title}, ${fmtWhen(e.starts_at, e)}${place(e) ? `, ${place(e)}` : ""}. I'll text the day before, and if someone else new is going, I'll introduce you two so you can walk in together.`,

  declined: () => `No problem. Nothing you need to do, I'll keep looking.`,

  togetherOn: () =>
    `Got it. If someone else new is going, I'll introduce you two before it starts so you can walk in together.`,

  reminder: (e: EventRow) =>
    `Tomorrow: ${e.title} at ${fmtTime(e.starts_at, e)}${place(e) ? `, ${place(e)}` : ""}${e.address ? ` (${e.address})` : ""}.${e.meet_point ? ` Meet: ${e.meet_point}.` : ""} Plans changed? Reply PASS so the host knows.`,

  pairing: (e: EventRow, buddyName: string) =>
    `Good news: ${buddyName} is also new to ${e.title} and wants to walk in together. Meet ${e.meet_point ? e.meet_point : "out front"} at ${fmtTime(new Date(e.starts_at.getTime() - 10 * 60_000), e)}, 10 minutes before. I told ${buddyName} to look for you too.`,

  followup: (e: EventRow) =>
    `How was ${e.title}? Reply 1 if you loved it, 2 if it was ok, 3 if it wasn't for you. Want more like it? Reply AGAIN.`,

  thanksFeedback: (loved: boolean) =>
    loved
      ? `Love that. I'll look for the next one like it. Reply AGAIN if you want to go back to this one too.`
      : `Thanks for telling me. It helps me find better ones for you.`,

  again: () => `Noted. I'll let you know when it's on again, and look for more like it.`,

  unknownSender: () =>
    `overlap: Hi! I don't have you yet. Tell me what you're into here and I'll text you when something fits: ${appUrl()}`,

  hostReceived: (e: EventRow) =>
    `overlap: Thanks for posting "${e.title}". I'll review it and start finding people who'd love it. Reply STOP to opt out.`,

  hostLive: (e: EventRow) =>
    `overlap: "${e.title}" is live. I'm finding people who fit and will text you who's coming.`,
};
