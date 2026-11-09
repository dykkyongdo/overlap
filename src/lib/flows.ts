import "server-only";
import { suggestMatches, interpretReply } from "./ai";
import { TIMEZONE } from "./config";
import { sms } from "./copy";
import { normalizePhone } from "./phone";
import * as repo from "./repo";
import { sendSms } from "./sms";
import { fmtWhen, localHour, tzOf } from "./time";
import type { EventRow, Invite, Person } from "./types";

// The product's behaviour, step by step. Pages, the SMS webhook and the daily
// job all call into here, so a pass accepted by text and a pass accepted on
// the web go through exactly the same code.

// ───────────────────────── joining & hosting

export async function signUp(input: repo.PersonInput) {
  const { person, isNew, wasInactive } = await repo.upsertPerson(input);
  if (isNew) await sendSms({ to: person.phone, body: sms.welcome(person), kind: "welcome", personId: person.id });
  else if (wasInactive) await sendSms({ to: person.phone, body: sms.welcomeBack(person), kind: "welcome", personId: person.id });
  return person;
}

export async function submitHostPlan(input: repo.EventInput) {
  const event = await repo.createEvent(input, "pending", "host_form");
  if (event.host_phone) await sendSms({ to: event.host_phone, body: sms.hostReceived(event), kind: "host" });
  return event;
}

export async function approveEvent(eventId: string) {
  const event = await repo.getEvent(eventId);
  if (!event) return;
  await repo.setEventStatus(eventId, "live");
  if (event.status === "pending" && event.host_phone) {
    await sendSms({ to: event.host_phone, body: sms.hostLive(event), kind: "host" });
  }
}

// ───────────────────────── matching

export async function findPeople(eventId: string) {
  const event = await repo.getEvent(eventId);
  if (!event) throw new Error("Event not found");
  const candidates = await repo.candidatesForEvent(eventId);
  const spots = event.newcomer_spots || event.capacity || 10;
  const limit = Math.max(3, Math.min(40, Math.round(spots * 1.5))); // not everyone says yes
  const outcome = await suggestMatches(event, candidates, limit);

  const names = new Map(candidates.map((c) => [c.id, c.first_name]));
  const buddy = new Map<string, { id: string; why: string }>();
  for (const p of outcome.pairs) {
    buddy.set(p.a, { id: p.b, why: p.why });
    buddy.set(p.b, { id: p.a, why: p.why });
  }

  await repo.replaceSuggestions(
    eventId,
    outcome.matches.map((m) => {
      const b = buddy.get(m.person_id);
      return {
        person_id: m.person_id,
        reason: m.reason,
        admin_note: m.note,
        fit: m.fit,
        pair_hint: b ? `Walk in with ${names.get(b.id)}: ${b.why}` : null,
        pair_person_id: b?.id ?? null,
      };
    })
  );
  return { candidates: candidates.length, suggested: outcome.matches.length, engine: outcome.engine, warning: outcome.warning };
}

export async function sendPasses(eventId: string, items: { inviteId: string; reason: string }[]) {
  const event = await repo.getEvent(eventId);
  if (!event) throw new Error("Event not found");
  let sent = 0;
  const failed: string[] = [];
  for (const item of items) {
    const invite = await repo.getInvite(item.inviteId);
    if (!invite || invite.event_id !== eventId || invite.status !== "suggested") continue;
    const person = await repo.getPerson(invite.person_id);
    if (!person || person.status !== "active") continue;
    const reason = item.reason.trim() || invite.reason;
    const res = await sendSms({
      to: person.phone,
      body: sms.pass(person, event, reason, invite.token),
      kind: "pass",
      personId: person.id,
      inviteId: invite.id,
    });
    if (res.ok) {
      await repo.updateInvite(invite.id, { reason, status: "sent", sent_at: new Date() });
      sent++;
    } else failed.push(`${person.first_name}: ${res.error}`);
  }
  return { sent, failed };
}

// ───────────────────────── answering a pass

async function load(inviteId: string): Promise<{ invite: Invite; event: EventRow; person: Person } | null> {
  const invite = await repo.getInvite(inviteId);
  if (!invite) return null;
  const [event, person] = await Promise.all([repo.getEvent(invite.event_id), repo.getPerson(invite.person_id)]);
  return event && person ? { invite, event, person } : null;
}

export function canRespond(invite: Invite, event: EventRow) {
  return ["sent", "accepted", "declined"].includes(invite.status) && event.starts_at.getTime() > Date.now() && event.status !== "cancelled";
}

export async function respond(
  inviteId: string,
  answer: "accept" | "decline",
  opts: { declineReason?: string | null; together?: boolean } = {}
) {
  const ctx = await load(inviteId);
  if (!ctx || !canRespond(ctx.invite, ctx.event)) return false;
  const { invite, event, person } = ctx;
  const target = answer === "accept" ? "accepted" : "declined";
  if (invite.status === target && opts.declineReason === undefined && opts.together === undefined) return true;

  await repo.updateInvite(invite.id, {
    status: target,
    responded_at: new Date(),
    ...(answer === "decline" ? { decline_reason: opts.declineReason ?? invite.decline_reason, walk_in_together: false } : {}),
    ...(answer === "accept" && opts.together !== undefined ? { walk_in_together: opts.together } : {}),
  });

  if (invite.status !== target) {
    const body = answer === "decline" ? sms.declined() : opts.together ? sms.acceptedTogether(event) : sms.accepted(event);
    await sendSms({ to: person.phone, body, kind: answer === "accept" ? "confirm" : "decline", personId: person.id, inviteId: invite.id });
  }
  return true;
}

export async function setDeclineReason(inviteId: string, reason: string) {
  await repo.updateInvite(inviteId, { decline_reason: reason });
}

export async function setTogether(inviteId: string, on: boolean, notify: boolean) {
  const ctx = await load(inviteId);
  if (!ctx || ctx.invite.status !== "accepted") return false;
  await repo.updateInvite(inviteId, { walk_in_together: on });
  if (on && notify) await sendSms({ to: ctx.person.phone, body: sms.togetherOn(), kind: "together", personId: ctx.person.id, inviteId });
  return true;
}

/** Introduce newcomers who asked to walk in together. AI-suggested pairs first, then anyone left. */
export async function pairWalkIns(eventId: string) {
  const event = await repo.getEvent(eventId);
  if (!event) return { pairs: 0, unpaired: 0 };
  const waiting = (await repo.invitesForEvent(eventId)).filter((i) => i.status === "accepted" && i.walk_in_together && !i.buddy_invite_id);
  const byPerson = new Map(waiting.map((i) => [i.person_id, i]));
  const done = new Set<string>();
  const pairs: [repo.InviteWithPerson, repo.InviteWithPerson][] = [];

  for (const i of waiting) {
    if (done.has(i.id) || !i.pair_person_id) continue;
    const other = byPerson.get(i.pair_person_id);
    if (other && !done.has(other.id) && other.id !== i.id) {
      pairs.push([i, other]);
      done.add(i.id).add(other.id);
    }
  }
  const rest = waiting.filter((i) => !done.has(i.id));
  for (let k = 0; k + 1 < rest.length; k += 2) {
    pairs.push([rest[k], rest[k + 1]]);
    done.add(rest[k].id).add(rest[k + 1].id);
  }

  for (const [a, b] of pairs) {
    const now = new Date();
    await repo.updateInvite(a.id, { buddy_invite_id: b.id, paired_at: now });
    await repo.updateInvite(b.id, { buddy_invite_id: a.id, paired_at: now });
    await sendSms({ to: a.phone, body: sms.pairing(event, b.first_name), kind: "pairing", personId: a.person_id, inviteId: a.id });
    await sendSms({ to: b.phone, body: sms.pairing(event, a.first_name), kind: "pairing", personId: b.person_id, inviteId: b.id });
  }
  return { pairs: pairs.length, unpaired: waiting.length - done.size };
}

// ───────────────────────── after the event

export async function markAttendance(inviteId: string, value: "attended" | "no_show" | null) {
  await repo.updateInvite(inviteId, { attendance: value });
}

const FEEDBACK = { "1": "loved", "2": "ok", "3": "not_for_me" } as const;

async function recordFeedback(invite: Invite, person: Person, feedback: "loved" | "ok" | "not_for_me") {
  await repo.updateInvite(invite.id, {
    feedback,
    attendance: invite.attendance ?? "attended", // answering "how was it" means they went
  });
  await sendSms({ to: person.phone, body: sms.thanksFeedback(feedback === "loved"), kind: "reply", personId: person.id, inviteId: invite.id });
}

/** Never text people in the middle of their night. Anything skipped goes out on the next run. */
const awakeNow = (e: EventRow) => {
  const h = localHour(new Date(), tzOf(e));
  return h >= 9 && h < 21;
};

/** Runs once a day (Vercel Cron) and from the admin "Run daily jobs" button. Safe to run twice. */
export async function runDailyJobs() {
  let reminders = 0;
  let followups = 0;

  for (const inv of await repo.invitesNeedingReminder(TIMEZONE)) {
    const ctx = await load(inv.id);
    if (!ctx || ctx.person.status !== "active" || !awakeNow(ctx.event)) continue;
    await sendSms({ to: ctx.person.phone, body: sms.reminder(ctx.event), kind: "reminder", personId: ctx.person.id, inviteId: inv.id });
    await repo.updateInvite(inv.id, { reminder_sent_at: new Date() });
    reminders++;
  }

  // One "how was it?" per person per day, so a reply of "1" is never ambiguous.
  // If someone went to two things, the second follow-up goes out tomorrow.
  const askedToday = new Set<string>();
  for (const inv of await repo.invitesNeedingFollowup(TIMEZONE)) {
    const ctx = await load(inv.id);
    if (!ctx || ctx.person.status !== "active" || askedToday.has(ctx.person.id) || !awakeNow(ctx.event)) continue;
    askedToday.add(ctx.person.id);
    await sendSms({ to: ctx.person.phone, body: sms.followup(ctx.event), kind: "followup", personId: ctx.person.id, inviteId: inv.id });
    await repo.updateInvite(inv.id, { followup_sent_at: new Date() });
    followups++;
  }

  const expired = await repo.expireStaleInvites();
  const closed = await repo.closePastEvents();
  return { reminders, followups, expired, closed };
}

// ───────────────────────── incoming texts

const words = (...w: string[]) => new Set(w);
const STOP = words("STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPTOUT", "REVOKE");
const START = words("START", "UNSTOP");
const HELP = words("HELP", "INFO");
const ACCEPT = words("IN", "IM IN", "I'M IN", "YES", "Y", "YEP", "YEAH", "COUNT ME IN", "I'M IN TOGETHER");
const DECLINE = words("PASS", "NO", "N", "NOPE", "NOT THIS ONE", "CANT", "CAN'T", "CANT MAKE IT", "CAN'T MAKE IT");
const TOGETHER = words("TOGETHER", "PAIR", "BUDDY", "PAIR ME");
const AGAIN = words("AGAIN");
const RESUME = words("RESUME");

export async function handleInbound({ from, body, sid }: { from: string; body: string; sid?: string | null }) {
  const phone = normalizePhone(from) ?? from;
  const person = await repo.getPersonByPhone(phone);
  const msg = await repo.logMessage({
    person_id: person?.id ?? null,
    phone,
    direction: "in",
    body,
    kind: "inbound",
    provider_sid: sid ?? null,
    status: "received",
  });
  const word = body.toUpperCase().replace(/[\u2019`]/g, "'").replace(/[^A-Z0-9' ]/g, "").replace(/\s+/g, " ").trim();
  const note = (intent: string, summary: string, needs_reply = false) =>
    repo.annotateMessage(msg.id, { ai_intent: intent, ai_summary: summary, needs_reply });

  // Carrier keywords. Twilio already replies to these and blocks texts after STOP;
  // we mirror the status so the admin and matching respect it too.
  if (STOP.has(word)) {
    if (person) await repo.setPersonStatus(person.id, "stopped");
    return note("stop", "Opted out");
  }
  if (START.has(word)) {
    if (person) await repo.setPersonStatus(person.id, "active");
    return note("start", "Opted back in");
  }
  if (HELP.has(word)) return note("help", "Asked for help (Twilio auto-replies)");

  if (!person) {
    if ((await repo.countMessagesToPhone(phone, "unknown")) === 0) {
      await sendSms({ to: phone, body: sms.unknownSender(), kind: "unknown" });
    }
    return note("unknown", "Not signed up yet", true);
  }

  if (RESUME.has(word)) {
    await repo.setPersonStatus(person.id, "active");
    await sendSms({ to: phone, body: "Welcome back. I'll text you when something fits.", kind: "reply", personId: person.id });
    return note("resume", "Resumed passes");
  }

  const [open, awaiting, upcoming, followedUp] = await Promise.all([
    repo.openInviteForPerson(person.id),
    repo.awaitingFeedbackInvite(person.id),
    repo.upcomingAcceptedInvite(person.id),
    repo.recentFollowedUpInvite(person.id),
  ]);

  // Fast path: the replies we asked for.
  if (open && ACCEPT.has(word)) {
    await respond(open.id, "accept", word.includes("TOGETHER") ? { together: true } : {});
    return note("accept", "Accepted the pass");
  }
  if (open && DECLINE.has(word)) {
    await respond(open.id, "decline");
    return note("decline", "Passed");
  }
  if (!open && upcoming && DECLINE.has(word)) {
    await respond(upcoming.id, "decline");
    return note("decline", "Can't make it anymore");
  }
  if (TOGETHER.has(word) && (open || upcoming)) {
    if (open) await respond(open.id, "accept", { together: true });
    else await setTogether(upcoming!.id, true, true);
    return note("together", "Wants to walk in with someone");
  }
  if (awaiting && word in FEEDBACK) {
    await recordFeedback(awaiting, person, FEEDBACK[word as keyof typeof FEEDBACK]);
    return note("feedback", `Feedback: ${FEEDBACK[word as keyof typeof FEEDBACK]}`);
  }
  if (AGAIN.has(word) && followedUp) {
    await repo.updateInvite(followedUp.id, { wants_again: true });
    await sendSms({ to: phone, body: sms.again(), kind: "reply", personId: person.id, inviteId: followedUp.id });
    return note("again", "Wants to go again");
  }

  // Anything else: let Claude read it, apply clear answers, and draft a reply for you.
  const describe = async (inv: Invite | null) => {
    if (!inv) return null;
    const e = await repo.getEvent(inv.event_id);
    return e ? { title: e.title, when: fmtWhen(e.starts_at, tzOf(e)), where: e.venue_name } : null;
  };
  const reading = await interpretReply(body, {
    first_name: person.first_name,
    open_pass: await describe(open),
    upcoming_plan_they_accepted: await describe(upcoming),
    asked_how_it_went_for: await describe(awaiting ?? followedUp),
  });

  if (!reading) return note("unread", "Needs a reply", true);

  let applied = false;
  if (!reading.needs_human) {
    if (reading.intent === "accept" && open) applied = await respond(open.id, "accept");
    else if (reading.intent === "decline" && (open || upcoming)) applied = await respond((open ?? upcoming)!.id, "decline");
    else if (reading.intent === "together" && (open || upcoming)) {
      applied = open ? await respond(open.id, "accept", { together: true }) : await setTogether(upcoming!.id, true, true);
    } else if (reading.intent === "feedback" && awaiting && reading.feedback !== "none") {
      await recordFeedback(awaiting, person, reading.feedback);
      applied = true;
    } else if (reading.intent === "again" && followedUp) {
      await repo.updateInvite(followedUp.id, { wants_again: true });
      await sendSms({ to: phone, body: sms.again(), kind: "reply", personId: person.id });
      applied = true;
    }
  }
  if (reading.intent === "pause") {
    await repo.setPersonStatus(person.id, "paused");
  }
  await repo.annotateMessage(msg.id, {
    ai_intent: reading.intent,
    ai_summary: reading.summary,
    ai_suggested_reply: applied ? null : reading.suggested_reply || null,
    needs_reply: !applied,
  });
}
