import { Chips, FieldError } from "./form";
import { TimezoneSelect } from "./TimezoneSelect";
import { TIMEZONE } from "@/lib/config";
import { CITIES, HOST_CONSENT_TEXT, INTERESTS } from "@/lib/options";
import { dateToLocalInput, tzOf } from "@/lib/time";
import type { EventRow } from "@/lib/types";

// The fields for a plan/event. Used by the public host form and the admin.

export function EventFields({
  errors = {},
  event,
  audience,
}: {
  errors?: Record<string, string>;
  event?: EventRow | null;
  audience: "host" | "admin";
}) {
  const e = errors;
  const knownTags = event?.tags.filter((t) => INTERESTS.includes(t)) ?? [];
  const otherTags = event?.tags.filter((t) => !INTERESTS.includes(t)).join(", ") ?? "";
  const tz = event ? tzOf(event) : TIMEZONE;
  return (
    <div className="grid gap-7">
      <div>
        <label className="field-label" htmlFor="title">What&apos;s the plan?</label>
        <input id="title" name="title" className="input" placeholder="Sunday 5k and coffee" defaultValue={event?.title} />
        <FieldError message={e.title} />
      </div>

      <div>
        <label className="field-label" htmlFor="description">Tell people what it&apos;s like</label>
        <textarea
          id="description"
          name="description"
          rows={4}
          className="input resize-none"
          placeholder="Easy 5k along the seawall at conversation pace, then coffee at Aubade. Usually 10–15 people, lots of first-timers."
          defaultValue={event?.description ?? ""}
        />
      </div>

      <div>
        <span className="field-label">What is it about?</span>
        <Chips name="tags" options={INTERESTS} defaultValue={knownTags} />
        <input name="tags_other" className="input mt-3" placeholder="Other tags, separated by commas" defaultValue={otherTags} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="starts_at">Starts</label>
          <input
            id="starts_at"
            name="starts_at"
            type="datetime-local"
            className="input"
            defaultValue={event ? dateToLocalInput(event.starts_at, tz) : undefined}
          />
          <FieldError message={e.starts_at} />
        </div>
        <div>
          <label className="field-label" htmlFor="ends_at">Ends (optional)</label>
          <input
            id="ends_at"
            name="ends_at"
            type="datetime-local"
            className="input"
            defaultValue={event?.ends_at ? dateToLocalInput(event.ends_at, tz) : undefined}
          />
          <FieldError message={e.ends_at} />
        </div>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="timezone">Time zone</label>
          <TimezoneSelect defaultValue={event?.timezone} fallback={TIMEZONE} />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="venue_name">Where</label>
          <input id="venue_name" name="venue_name" className="input" placeholder="Kits Beach, lifeguard tower" defaultValue={event?.venue_name ?? ""} />
        </div>
        <div>
          <label className="field-label" htmlFor="address">Address (optional)</label>
          <input id="address" name="address" className="input" placeholder="1499 Arbutus St" defaultValue={event?.address ?? ""} />
        </div>
        <div>
          <label className="field-label" htmlFor="city">City</label>
          <input id="city" name="city" className="input" list="city-options" placeholder="Vancouver" autoComplete="address-level2" defaultValue={event?.city ?? ""} />
          <datalist id="city-options">
            {CITIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <FieldError message={e.city} />
        </div>
        <div>
          <label className="field-label" htmlFor="neighborhood">Neighbourhood (optional)</label>
          <input id="neighborhood" name="neighborhood" className="input" placeholder="Kitsilano" defaultValue={event?.neighborhood ?? ""} />
        </div>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="meet_point">Where should newcomers meet? (optional)</label>
          <input id="meet_point" name="meet_point" className="input" placeholder="By the blue bench at the entrance" defaultValue={event?.meet_point ?? ""} />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-3">
        <div>
          <label className="field-label" htmlFor="newcomer_spots">Spots for new people</label>
          <input id="newcomer_spots" name="newcomer_spots" type="number" min={1} className="input" placeholder="8" defaultValue={event?.newcomer_spots ?? ""} />
        </div>
        <div>
          <label className="field-label" htmlFor="capacity">Total size (optional)</label>
          <input id="capacity" name="capacity" type="number" min={1} className="input" placeholder="20" defaultValue={event?.capacity ?? ""} />
        </div>
        <div>
          <label className="field-label" htmlFor="cost">Cost</label>
          <input id="cost" name="cost" className="input" placeholder="Free" defaultValue={event?.cost ?? ""} />
        </div>
      </div>

      <div>
        <label className="field-label" htmlFor="who_its_for">Who would love this?</label>
        <textarea
          id="who_its_for"
          name="who_its_for"
          rows={2}
          className="input resize-none"
          placeholder="Anyone who runs a bit and wants friends who do too. All paces, no one gets left behind."
          defaultValue={event?.who_its_for ?? ""}
        />
        <p className="field-hint">This is what your agent matches on. Be specific about the kind of person, not just the activity.</p>
      </div>

      <div className="grid gap-5 rounded-2xl bg-soft p-5 sm:grid-cols-3">
        <div>
          <label className="field-label" htmlFor="host_name">{audience === "host" ? "Your name" : "Host name"}</label>
          <input id="host_name" name="host_name" className="input" placeholder="Jordan" defaultValue={event?.host_name} />
          <FieldError message={e.host_name} />
        </div>
        <div>
          <label className="field-label" htmlFor="host_phone">{audience === "host" ? "Your mobile" : "Host mobile"}</label>
          <input id="host_phone" name="host_phone" type="tel" className="input" placeholder="604 555 1234" defaultValue={event?.host_phone ?? ""} />
          <FieldError message={e.host_phone} />
        </div>
        <div>
          <label className="field-label" htmlFor="host_email">Email (optional)</label>
          <input id="host_email" name="host_email" type="email" className="input" defaultValue={event?.host_email ?? ""} />
        </div>
        {audience === "host" && (
          <div className="sm:col-span-3">
            <label className="flex cursor-pointer items-start gap-3 text-[14px] leading-relaxed">
              <input type="checkbox" name="host_consent" value="yes" className="mt-1 h-5 w-5 shrink-0 accent-ink" />
              <span>{HOST_CONSENT_TEXT}</span>
            </label>
            <FieldError message={e.host_consent} />
          </div>
        )}
      </div>
    </div>
  );
}
