import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { one, sql } from "./db";
import { MAX_PASSES_PER_WEEK } from "./config";
import type { EventRow, EventStatus, Invite, Message, Person, PersonStatus } from "./types";

// All database reads and writes live here. Pages and flows call these functions
// instead of writing SQL themselves.

export const newId = () => randomUUID();
export const newToken = () => randomBytes(9).toString("base64url"); // 12 chars, unguessable

const json = (v: unknown) => JSON.stringify(v ?? []);

// ───────────────────────── people

export type PersonInput = {
  first_name: string;
  phone: string;
  city: string | null;
  neighborhood: string | null;
  interests: string[];
  availability: string[];
  formats: string[];
  about: string | null;
  consent_text: string;
  source: string | null;
};

/** Sign-ups are keyed by phone: signing up again updates your profile. */
export async function upsertPerson(input: PersonInput): Promise<{ person: Person; isNew: boolean; wasInactive: boolean }> {
  const existing = await getPersonByPhone(input.phone);
  if (existing) {
    const person = (await one<Person>(
      `update people set first_name=$2, neighborhood=$3, interests=$4::jsonb, availability=$5::jsonb,
         formats=$6::jsonb, about=$7, consent_text=$8, city=$9, sms_consent_at=now(), status='active', updated_at=now()
       where id=$1 returning *`,
      [existing.id, input.first_name, input.neighborhood, json(input.interests), json(input.availability), json(input.formats), input.about, input.consent_text, input.city]
    ))!;
    return { person, isNew: false, wasInactive: existing.status !== "active" };
  }
  const person = (await one<Person>(
    `insert into people (id, first_name, phone, city, neighborhood, interests, availability, formats, about, consent_text, sms_consent_at, source)
     values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9,$10,now(),$11) returning *`,
    [newId(), input.first_name, input.phone, input.city, input.neighborhood, json(input.interests), json(input.availability), json(input.formats), input.about, input.consent_text, input.source]
  ))!;
  return { person, isNew: true, wasInactive: false };
}

export const getPerson = (id: string) => one<Person>(`select * from people where id=$1`, [id]);
export const getPersonByPhone = (phone: string) => one<Person>(`select * from people where phone=$1`, [phone]);

export async function setPersonStatus(id: string, status: PersonStatus) {
  await sql(`update people set status=$2, updated_at=now() where id=$1`, [id, status]);
}

export async function setPersonNotes(id: string, notes: string) {
  await sql(`update people set notes=$2, updated_at=now() where id=$1`, [id, notes]);
}

export type PersonWithStats = Person & { sent: number; accepted: number; attended: number };

export async function listPeople(): Promise<PersonWithStats[]> {
  return sql<PersonWithStats>(
    `select p.*,
       count(i.id) filter (where i.status in ('sent','accepted','declined','expired'))::int as sent,
       count(i.id) filter (where i.status = 'accepted')::int as accepted,
       count(i.id) filter (where i.attendance = 'attended')::int as attended
     from people p left join invites i on i.person_id = p.id
     group by p.id order by p.created_at desc`
  );
}

// ───────────────────────── events

export type EventInput = {
  title: string;
  description: string | null;
  tags: string[];
  starts_at: Date;
  ends_at: Date | null;
  venue_name: string | null;
  address: string | null;
  city: string | null;
  neighborhood: string | null;
  timezone: string | null;
  meet_point: string | null;
  capacity: number | null;
  newcomer_spots: number | null;
  who_its_for: string | null;
  cost: string | null;
  host_name: string;
  host_phone: string | null;
  host_email: string | null;
};

export async function createEvent(input: EventInput, status: EventStatus, source: string): Promise<EventRow> {
  return (await one<EventRow>(
    `insert into events (id, title, description, tags, starts_at, ends_at, venue_name, address, neighborhood, meet_point,
       capacity, newcomer_spots, who_its_for, cost, host_name, host_phone, host_email, status, source, city, timezone)
     values ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) returning *`,
    [newId(), input.title, input.description, json(input.tags), input.starts_at, input.ends_at, input.venue_name, input.address,
     input.neighborhood, input.meet_point, input.capacity, input.newcomer_spots, input.who_its_for, input.cost,
     input.host_name, input.host_phone, input.host_email, status, source, input.city, input.timezone]
  ))!;
}

export async function updateEvent(id: string, input: EventInput) {
  await sql(
    `update events set title=$2, description=$3, tags=$4::jsonb, starts_at=$5, ends_at=$6, venue_name=$7, address=$8,
       neighborhood=$9, meet_point=$10, capacity=$11, newcomer_spots=$12, who_its_for=$13, cost=$14,
       host_name=$15, host_phone=$16, host_email=$17, city=$18, timezone=$19 where id=$1`,
    [id, input.title, input.description, json(input.tags), input.starts_at, input.ends_at, input.venue_name, input.address,
     input.neighborhood, input.meet_point, input.capacity, input.newcomer_spots, input.who_its_for, input.cost,
     input.host_name, input.host_phone, input.host_email, input.city, input.timezone]
  );
}

export const getEvent = (id: string) => one<EventRow>(`select * from events where id=$1`, [id]);

export async function setEventStatus(id: string, status: EventStatus) {
  await sql(`update events set status=$2 where id=$1`, [id, status]);
}

export type EventWithCounts = EventRow & { suggested: number; sent: number; accepted: number; attended: number };

export async function listEvents(): Promise<EventWithCounts[]> {
  return sql<EventWithCounts>(
    `select e.*,
       count(i.id) filter (where i.status = 'suggested')::int as suggested,
       count(i.id) filter (where i.status in ('sent','accepted','declined','expired'))::int as sent,
       count(i.id) filter (where i.status = 'accepted')::int as accepted,
       count(i.id) filter (where i.attendance = 'attended')::int as attended
     from events e left join invites i on i.event_id = e.id
     group by e.id
     order by (e.starts_at < now() - interval '1 day'), case when e.starts_at >= now() - interval '1 day' then e.starts_at end asc, e.starts_at desc`
  );
}

// ───────────────────────── matching candidates

export type Candidate = Person & {
  events_attended: number;
  passes_this_week: number;
  recent_passes: { title: string; reason: string | null }[];
};

/**
 * Everyone who could get a pass for this event right now. Only people in the
 * event's city ("Vancouver" matches "vancouver, BC"); people with no city are
 * included so nobody falls through the cracks.
 */
export async function candidatesForEvent(eventId: string): Promise<Candidate[]> {
  return sql<Candidate>(
    `select p.*,
       (select count(*)::int from invites a where a.person_id = p.id and a.attendance = 'attended') as events_attended,
       (select count(*)::int from invites w where w.person_id = p.id and w.sent_at > now() - interval '7 days') as passes_this_week,
       coalesce((select json_agg(json_build_object('title', e2.title, 'reason', d.decline_reason))
                 from (select * from invites where person_id = p.id and status = 'declined' order by responded_at desc nulls last limit 3) d
                 join events e2 on e2.id = d.event_id), '[]'::json) as recent_passes
     from people p
     cross join (select city from events where id = $1) ev
     where p.status = 'active' and p.sms_consent_at is not null
       and (ev.city is null or p.city is null
            or lower(trim(split_part(p.city, ',', 1))) = lower(trim(split_part(ev.city, ',', 1))))
       and not exists (select 1 from invites x where x.person_id = p.id and x.event_id = $1)
       and (select count(*) from invites w where w.person_id = p.id and w.sent_at > now() - interval '7 days') < $2
     order by p.created_at asc`,
    [eventId, MAX_PASSES_PER_WEEK]
  );
}

// ───────────────────────── invites (passes)

export type SuggestionInput = {
  person_id: string;
  reason: string;
  admin_note: string | null;
  fit: string | null;
  pair_hint: string | null;
  pair_person_id: string | null;
};

/** Replace this event's un-sent suggestions with a fresh set. Sent passes are never touched. */
export async function replaceSuggestions(eventId: string, items: SuggestionInput[]) {
  await sql(`delete from invites where event_id=$1 and status='suggested'`, [eventId]);
  for (const s of items) {
    await sql(
      `insert into invites (id, event_id, person_id, token, reason, admin_note, fit, pair_hint, pair_person_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (event_id, person_id) do nothing`,
      [newId(), eventId, s.person_id, newToken(), s.reason, s.admin_note, s.fit, s.pair_hint, s.pair_person_id]
    );
  }
}

export async function addSuggestion(eventId: string, s: SuggestionInput) {
  await sql(
    `insert into invites (id, event_id, person_id, token, reason, admin_note, fit)
     values ($1,$2,$3,$4,$5,$6,$7) on conflict (event_id, person_id) do nothing`,
    [newId(), eventId, s.person_id, newToken(), s.reason, s.admin_note, s.fit]
  );
}

export type InviteWithPerson = Invite & {
  first_name: string;
  phone: string;
  neighborhood: string | null;
  interests: string[];
  person_status: PersonStatus;
  events_attended: number;
};

export async function invitesForEvent(eventId: string): Promise<InviteWithPerson[]> {
  return sql<InviteWithPerson>(
    `select i.*, p.first_name, p.phone, p.neighborhood, p.interests, p.status as person_status,
       (select count(*)::int from invites a where a.person_id = p.id and a.attendance = 'attended' and a.id <> i.id) as events_attended
     from invites i join people p on p.id = i.person_id
     where i.event_id = $1
     order by case i.fit when 'strong' then 0 when 'good' then 1 else 2 end, i.created_at`,
    [eventId]
  );
}

export const getInvite = (id: string) => one<Invite>(`select * from invites where id=$1`, [id]);
export const getInviteByToken = (token: string) => one<Invite>(`select * from invites where token=$1`, [token]);

type InviteFields = Partial<Omit<Invite, "id" | "event_id" | "person_id" | "token" | "created_at">>;
const INVITE_COLUMNS = new Set([
  "reason", "admin_note", "fit", "pair_hint", "pair_person_id", "status", "walk_in_together", "buddy_invite_id",
  "attendance", "feedback", "wants_again", "decline_reason", "sent_at", "responded_at", "reminder_sent_at",
  "followup_sent_at", "paired_at",
]);

export async function updateInvite(id: string, fields: InviteFields) {
  const keys = Object.keys(fields).filter((k) => INVITE_COLUMNS.has(k));
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k}=$${i + 2}`).join(", ");
  await sql(`update invites set ${sets} where id=$1`, [id, ...keys.map((k) => (fields as Record<string, unknown>)[k])]);
}

export async function deleteInvite(id: string) {
  await sql(`delete from invites where id=$1 and status='suggested'`, [id]);
}

/** The pass someone is most likely replying to: sent, not answered, event still ahead. */
export async function openInviteForPerson(personId: string): Promise<Invite | null> {
  return one<Invite>(
    `select i.* from invites i join events e on e.id = i.event_id
     where i.person_id=$1 and i.status='sent' and e.starts_at > now()
     order by i.sent_at desc limit 1`,
    [personId]
  );
}

/** The latest accepted pass for an upcoming event (for "TOGETHER" replies). */
export async function upcomingAcceptedInvite(personId: string): Promise<Invite | null> {
  return one<Invite>(
    `select i.* from invites i join events e on e.id = i.event_id
     where i.person_id=$1 and i.status='accepted' and e.starts_at > now()
     order by e.starts_at asc limit 1`,
    [personId]
  );
}

/** A follow-up we sent ("how was it?") that hasn't been answered yet. */
export async function awaitingFeedbackInvite(personId: string): Promise<Invite | null> {
  return one<Invite>(
    `select i.* from invites i join events e on e.id = i.event_id
     where i.person_id=$1 and i.followup_sent_at is not null and i.feedback is null
       and i.followup_sent_at > now() - interval '5 days'
     order by i.followup_sent_at desc, e.starts_at desc limit 1`,
    [personId]
  );
}

/** The latest event we asked "how was it?" about, answered or not (for AGAIN replies). */
export async function recentFollowedUpInvite(personId: string): Promise<Invite | null> {
  return one<Invite>(
    `select i.* from invites i join events e on e.id = i.event_id
     where i.person_id=$1 and i.followup_sent_at is not null and i.followup_sent_at > now() - interval '7 days'
     order by i.followup_sent_at desc, e.starts_at desc limit 1`,
    [personId]
  );
}

export async function personInvites(personId: string) {
  return sql<Invite & { title: string; starts_at: Date; timezone: string | null }>(
    `select i.*, e.title, e.starts_at, e.timezone from invites i join events e on e.id = i.event_id
     where i.person_id=$1 order by e.starts_at desc`,
    [personId]
  );
}

// ───────────────────────── jobs (reminders, follow-ups)

// "Tomorrow" and "yesterday" are worked out in each event's own time zone.

export async function invitesNeedingReminder(defaultTz: string) {
  return sql<Invite>(
    `select i.* from invites i join events e on e.id = i.event_id
     where e.status = 'live' and i.status = 'accepted' and i.reminder_sent_at is null
       and to_char(e.starts_at at time zone coalesce(e.timezone, $1), 'YYYY-MM-DD')
         = to_char((now() at time zone coalesce(e.timezone, $1)) + interval '1 day', 'YYYY-MM-DD')`,
    [defaultTz]
  );
}

export async function invitesNeedingFollowup(defaultTz: string) {
  return sql<Invite>(
    `select i.* from invites i join events e on e.id = i.event_id
     where e.status in ('live','done') and i.status = 'accepted' and i.followup_sent_at is null
       and (i.attendance is null or i.attendance = 'attended')
       and to_char(e.starts_at at time zone coalesce(e.timezone, $1), 'YYYY-MM-DD')
         < to_char(now() at time zone coalesce(e.timezone, $1), 'YYYY-MM-DD')
       and e.starts_at > now() - interval '4 days'`,
    [defaultTz]
  );
}

export async function expireStaleInvites(): Promise<number> {
  const rows = await sql(
    `update invites set status='expired' where status='sent'
       and event_id in (select id from events where starts_at < now()) returning id`
  );
  return rows.length;
}

export async function closePastEvents(): Promise<number> {
  const rows = await sql(
    `update events set status='done' where status='live' and starts_at < now() - interval '1 day' returning id`
  );
  return rows.length;
}

// ───────────────────────── messages

export type MessageInput = {
  person_id: string | null;
  phone: string;
  direction: "in" | "out";
  body: string;
  kind: string | null;
  invite_id?: string | null;
  provider_sid?: string | null;
  status?: string | null;
  error?: string | null;
  needs_reply?: boolean;
};

export async function logMessage(m: MessageInput): Promise<Message> {
  return (await one<Message>(
    `insert into messages (id, person_id, phone, direction, body, kind, invite_id, provider_sid, status, error, needs_reply)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
    [newId(), m.person_id, m.phone, m.direction, m.body, m.kind, m.invite_id ?? null, m.provider_sid ?? null,
     m.status ?? null, m.error ?? null, m.needs_reply ?? false]
  ))!;
}

export async function annotateMessage(
  id: string,
  f: { needs_reply?: boolean; ai_intent?: string | null; ai_summary?: string | null; ai_suggested_reply?: string | null; kind?: string }
) {
  await sql(
    `update messages set needs_reply=coalesce($2, needs_reply), ai_intent=coalesce($3, ai_intent),
       ai_summary=coalesce($4, ai_summary), ai_suggested_reply=coalesce($5, ai_suggested_reply), kind=coalesce($6, kind)
     where id=$1`,
    [id, f.needs_reply ?? null, f.ai_intent ?? null, f.ai_summary ?? null, f.ai_suggested_reply ?? null, f.kind ?? null]
  );
}

export async function messagesForPerson(personId: string) {
  return sql<Message>(`select * from messages where person_id=$1 order by created_at asc`, [personId]);
}

export async function countMessagesToPhone(phone: string, kind: string) {
  const row = await one<{ n: number }>(`select count(*)::int as n from messages where phone=$1 and kind=$2`, [phone, kind]);
  return row?.n ?? 0;
}

export type InboxItem = Message & { first_name: string | null };

export async function inbox(limit = 200): Promise<InboxItem[]> {
  return sql<InboxItem>(
    `select m.*, p.first_name from messages m left join people p on p.id = m.person_id
     order by m.needs_reply desc, m.created_at desc limit $1`,
    [limit]
  );
}

export async function needsReplyCount(): Promise<number> {
  return (await one<{ n: number }>(`select count(*)::int as n from messages where needs_reply`))?.n ?? 0;
}

// ───────────────────────── metrics

export type Metrics = {
  people: number;
  activePeople: number;
  joinedThisWeek: number;
  passesSent: number;
  accepted: number;
  declined: number;
  attended: number;
  noShows: number;
  firstTimers: number;
  returners: number;
  feedbackLoved: number;
  feedbackOk: number;
  feedbackNot: number;
  wantsAgain: number;
  needsReply: number;
  liveEvents: number;
  pendingEvents: number;
};

export async function metrics(): Promise<Metrics> {
  const r = await one<Metrics>(
    `select
       (select count(*)::int from people) as "people",
       (select count(*)::int from people where status='active') as "activePeople",
       (select count(*)::int from people where created_at > now() - interval '7 days') as "joinedThisWeek",
       (select count(*)::int from invites where status in ('sent','accepted','declined','expired')) as "passesSent",
       (select count(*)::int from invites where status='accepted') as "accepted",
       (select count(*)::int from invites where status='declined') as "declined",
       (select count(*)::int from invites where attendance='attended') as "attended",
       (select count(*)::int from invites where attendance='no_show') as "noShows",
       (select count(*)::int from (select person_id from invites where attendance='attended' group by person_id) t) as "firstTimers",
       (select count(*)::int from (select person_id from invites where attendance='attended' group by person_id having count(*) >= 2) t) as "returners",
       (select count(*)::int from invites where feedback='loved') as "feedbackLoved",
       (select count(*)::int from invites where feedback='ok') as "feedbackOk",
       (select count(*)::int from invites where feedback='not_for_me') as "feedbackNot",
       (select count(*)::int from invites where wants_again) as "wantsAgain",
       (select count(*)::int from messages where needs_reply) as "needsReply",
       (select count(*)::int from events where status='live' and starts_at > now()) as "liveEvents",
       (select count(*)::int from events where status='pending') as "pendingEvents"`
  );
  return r!;
}

export async function acceptedCount(eventId: string): Promise<number> {
  return (await one<{ n: number }>(`select count(*)::int as n from invites where event_id=$1 and status='accepted'`, [eventId]))?.n ?? 0;
}
