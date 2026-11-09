import { normalizePhone } from "./phone";
import { TIMEZONE } from "./config";
import { isValidTimeZone, localInputToDate } from "./time";
import type { EventInput, PersonInput } from "./repo";
import { CONSENT_TEXT, CONSENT_VERSION } from "./options";

// Turning form submissions into clean data, with friendly error messages.

export type FormState = { ok: boolean; errors: Record<string, string>; message?: string; name?: string };
export const emptyForm: FormState = { ok: false, errors: {} };

const str = (fd: FormData, k: string, max = 2000) => String(fd.get(k) ?? "").trim().slice(0, max);
const opt = (fd: FormData, k: string, max = 2000) => str(fd, k, max) || null;
const list = (fd: FormData, k: string) =>
  [...new Set(fd.getAll(k).map((v) => String(v).trim()).filter(Boolean))].slice(0, 40);
const int = (fd: FormData, k: string) => {
  const v = str(fd, k);
  if (!v) return null;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 10000) : null;
};

export function parsePerson(fd: FormData): { data?: PersonInput; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const first_name = str(fd, "first_name", 60);
  const phone = normalizePhone(str(fd, "phone", 30));
  const extra = str(fd, "interests_other", 200)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const interests = [...list(fd, "interests"), ...extra];

  if (!first_name) errors.first_name = "What should your agent call you?";
  const city = str(fd, "city", 80);
  if (!phone) errors.phone = "That doesn't look like a phone number. Outside the US and Canada, start with your country code, like +44.";
  if (!city) errors.city = "Which city are you in? Your agent only looks for plans near you.";
  if (interests.length === 0 && !str(fd, "about")) errors.interests = "Pick a few things, or tell me in your own words below.";
  if (fd.get("consent") !== "yes") errors.consent = "Texts are how overlap works, so I need your OK.";

  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    data: {
      first_name,
      phone: phone!,
      city,
      neighborhood: opt(fd, "neighborhood", 80),
      interests,
      availability: list(fd, "availability"),
      formats: list(fd, "formats"),
      about: opt(fd, "about", 1200),
      consent_text: `${CONSENT_VERSION}: ${CONSENT_TEXT}`,
      source: opt(fd, "source", 80) ?? "web",
    },
  };
}

export function parseEvent(fd: FormData, opts: { requireHostConsentForPhone: boolean }): { data?: EventInput; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const title = str(fd, "title", 120);
  const host_name = str(fd, "host_name", 80);
  const city = str(fd, "city", 80);
  const tzRaw = str(fd, "timezone", 64);
  const timezone = tzRaw && isValidTimeZone(tzRaw) ? tzRaw : TIMEZONE;
  const starts_at = localInputToDate(str(fd, "starts_at"), timezone);
  const ends_raw = str(fd, "ends_at");
  const ends_at = ends_raw ? localInputToDate(ends_raw, timezone) : null;
  const rawPhone = str(fd, "host_phone", 30);
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  const extraTags = str(fd, "tags_other", 200)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!title) errors.title = "Give it a name, like 'Sunday 5k and coffee'.";
  if (!host_name) errors.host_name = "Who's hosting?";
  if (!city) errors.city = "Which city is it in?";
  if (!starts_at) errors.starts_at = "When does it start?";
  else if (starts_at.getTime() < Date.now() - 60 * 60_000 && opts.requireHostConsentForPhone) errors.starts_at = "That time has already passed.";
  if (ends_at && starts_at && ends_at <= starts_at) errors.ends_at = "It should end after it starts.";
  if (rawPhone && !phone) errors.host_phone = "That doesn't look like a phone number.";
  if (opts.requireHostConsentForPhone && phone && fd.get("host_consent") !== "yes") {
    errors.host_consent = "Tick this so I can text you about your plan, or leave your number out.";
  }
  if (Object.keys(errors).length) return { errors };

  return {
    errors,
    data: {
      title,
      description: opt(fd, "description", 2000),
      tags: [...list(fd, "tags"), ...extraTags],
      starts_at: starts_at!,
      ends_at,
      venue_name: opt(fd, "venue_name", 120),
      address: opt(fd, "address", 200),
      city,
      neighborhood: opt(fd, "neighborhood", 80),
      timezone,
      meet_point: opt(fd, "meet_point", 160),
      capacity: int(fd, "capacity"),
      newcomer_spots: int(fd, "newcomer_spots"),
      who_its_for: opt(fd, "who_its_for", 400),
      cost: opt(fd, "cost", 60),
      host_name,
      host_phone: phone,
      host_email: opt(fd, "host_email", 120),
    },
  };
}
