export type PersonStatus = "active" | "paused" | "stopped";

export type Person = {
  id: string;
  first_name: string;
  phone: string;
  city: string | null;
  neighborhood: string | null;
  interests: string[];
  availability: string[];
  formats: string[];
  about: string | null;
  status: PersonStatus;
  sms_consent_at: Date | null;
  consent_text: string | null;
  source: string | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
};

export type EventStatus = "pending" | "live" | "done" | "cancelled";

export type EventRow = {
  id: string;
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
  status: EventStatus;
  source: string | null;
  created_at: Date;
};

export type InviteStatus = "suggested" | "sent" | "accepted" | "declined" | "expired";

export type Invite = {
  id: string;
  event_id: string;
  person_id: string;
  token: string;
  reason: string;
  admin_note: string | null;
  fit: string | null;
  pair_hint: string | null;
  pair_person_id: string | null;
  status: InviteStatus;
  walk_in_together: boolean;
  buddy_invite_id: string | null;
  attendance: "attended" | "no_show" | null;
  feedback: "loved" | "ok" | "not_for_me" | null;
  wants_again: boolean | null;
  decline_reason: string | null;
  sent_at: Date | null;
  responded_at: Date | null;
  reminder_sent_at: Date | null;
  followup_sent_at: Date | null;
  paired_at: Date | null;
  created_at: Date;
};

export type Message = {
  id: string;
  person_id: string | null;
  phone: string;
  direction: "in" | "out";
  body: string;
  kind: string | null;
  invite_id: string | null;
  provider_sid: string | null;
  status: string | null;
  error: string | null;
  needs_reply: boolean;
  ai_intent: string | null;
  ai_summary: string | null;
  ai_suggested_reply: string | null;
  created_at: Date;
};
