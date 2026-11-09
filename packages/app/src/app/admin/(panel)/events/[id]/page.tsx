import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import {
  addPersonAction,
  attendanceAction,
  findPeopleAction,
  pairAction,
  setEventStatusAction,
  suggestionsAction,
} from "../../../actions";
import { ActionForm, Button } from "@/components/admin/ActionForm";
import { Empty, PageTitle, Pill, Section, Skeleton, Stat, pct, statusTone } from "@/components/admin/ui";
import { anthropicConfig } from "@/lib/config";
import { passUrl, sms } from "@/lib/copy";
import { DECLINE_REASONS } from "@/lib/options";
import { prettyPhone } from "@/lib/phone";
import { getEvent, invitesForEvent, listPeople, type InviteWithPerson } from "@/lib/repo";
import { fmtWhen, hasStarted, tzOf } from "@/lib/time";
import { TIMEZONES } from "@/lib/options";
import type { Person } from "@/lib/types";

export default function EventPage({ params }: PageProps<"/admin/events/[id]">) {
  return (
    <Suspense fallback={<Skeleton rows={6} />}>
      <EventDetail params={params} />
    </Suspense>
  );
}

const fitTone: Record<string, string> = { strong: "green", good: "blue", maybe: "grey" };
const feedbackLabel: Record<string, string> = { loved: "Loved it", ok: "It was ok", not_for_me: "Not for them" };

async function EventDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const event = await getEvent(id);
  if (!event) notFound();
  const [invites, people] = await Promise.all([invitesForEvent(id), listPeople()]);

  const suggested = invites.filter((i) => i.status === "suggested");
  const sent = invites.filter((i) => i.status !== "suggested");
  const accepted = sent.filter((i) => i.status === "accepted");
  const invited = new Set(invites.map((i) => i.person_id));
  const addable = people.filter((p) => p.status === "active" && !invited.has(p.id));
  const waitingForBuddy = accepted.filter((i) => i.walk_in_together && !i.buddy_invite_id);
  const started = hasStarted(event.starts_at);
  const live = event.status === "live";
  const usingClaude = anthropicConfig().enabled;

  return (
    <>
      <div className="mb-3">
        <Link href="/admin/events" className="btn-quiet text-[14px]">
          ← Events
        </Link>
      </div>
      <PageTitle
        title={event.title}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <Pill tone={statusTone[event.status]}>{event.status}</Pill>
            {fmtWhen(event.starts_at, tzOf(event))}
            {event.venue_name ? ` · ${event.venue_name}` : ""}
            {event.city ? ` · ${event.city}` : ""}
          </span>
        }
        actions={
          <>
            {event.status === "pending" && (
              <form action={setEventStatusAction.bind(null, id, "live")}>
                <Button className="btn-primary btn-sm" pendingText="Approving…">
                  Approve and go live
                </Button>
              </form>
            )}
            <Link href={`/admin/events/${id}/edit`} className="btn-secondary btn-sm">
              Edit
            </Link>
            {live && started && (
              <form action={setEventStatusAction.bind(null, id, "done")}>
                <Button className="btn-secondary btn-sm">Mark done</Button>
              </form>
            )}
            {event.status !== "cancelled" && event.status !== "done" && (
              <form action={setEventStatusAction.bind(null, id, "cancelled")}>
                <Button className="btn-danger btn-sm">Cancel event</Button>
              </form>
            )}
            {event.status === "cancelled" && (
              <form action={setEventStatusAction.bind(null, id, "live")}>
                <Button className="btn-secondary btn-sm">Restore</Button>
              </form>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Passes sent" value={sent.length} hint={`${suggested.length} suggestions waiting`} />
        <Stat label="Going" value={`${accepted.length}${event.newcomer_spots ? ` / ${event.newcomer_spots}` : ""}`} hint={`${pct(accepted.length, sent.length)} said yes`} />
        <Stat label="Walk in together" value={accepted.filter((i) => i.walk_in_together).length} hint={`${waitingForBuddy.length} waiting for a buddy`} />
        <Stat label="Went" value={sent.filter((i) => i.attendance === "attended").length} hint={`${sent.filter((i) => i.attendance === "no_show").length} no-shows`} />
      </div>

      <Section title="About this plan">
        <dl className="grid gap-x-8 gap-y-4 text-[15px] sm:grid-cols-2">
          <Info label="Host">
            {event.host_name}
            {event.host_phone && <span className="text-stone"> · {prettyPhone(event.host_phone)}</span>}
            {event.host_email && <span className="text-stone"> · {event.host_email}</span>}
          </Info>
          <Info label="Where">{[event.venue_name, event.address, event.neighborhood, event.city].filter(Boolean).join(", ") || "–"}</Info>
          <Info label="Time zone">{TIMEZONES.find((t) => t.value === tzOf(event))?.label ?? tzOf(event)}</Info>
          <Info label="Spots for new people">{event.newcomer_spots ?? "–"}{event.capacity ? ` (of ${event.capacity})` : ""}</Info>
          <Info label="Cost">{event.cost || "–"}</Info>
          <Info label="Meet point">{event.meet_point || "–"}</Info>
          <Info label="Tags">{event.tags.join(", ") || "–"}</Info>
          <Info label="Who would love it" wide>{event.who_its_for || "–"}</Info>
          <Info label="Description" wide>{event.description || "–"}</Info>
        </dl>
      </Section>

      <Section
        title="Find people"
        sub={
          usingClaude
            ? "Claude reads what every available member said in their own words, and suggests the ones this genuinely fits, with a reason for each."
            : "Using simple keyword matching. Add an Anthropic API key (Setup) to have Claude do this properly."
        }
      >
        {live ? (
          <ActionForm action={findPeopleAction.bind(null, id)}>
            <Button pendingText="Thinking… (this can take 20 seconds)">{suggested.length ? "Find people again" : "Find people"}</Button>
            <p className="mt-2 text-[13px] text-stone">
              Only looks at people in {event.city ?? "the event's city"}. Skips anyone already invited, paused, opted out, or who already got their weekly limit of passes.
            </p>
          </ActionForm>
        ) : (
          <Empty>{event.status === "pending" ? "Approve this plan first, then find people." : `This event is ${event.status}.`}</Empty>
        )}
      </Section>

      {(suggested.length > 0 || sent.length > 0) && (
        <Section
          title={`Suggestions (${suggested.length})`}
          sub="Read each reason as if you were them. Edit anything, untick anyone, then send. Nothing goes out until you press send."
        >
          {suggested[0] && <SmsPreview invite={suggested[0]} event={event} />}
          <ActionForm action={suggestionsAction.bind(null, id)}>
            {suggested.length === 0 && <Empty>No suggestions waiting. Use Find people above for more.</Empty>}
            <ul className="divide-y divide-line">
              {suggested.map((i) => (
                <li key={i.id} className="flex gap-4 py-4">
                  <input
                    type="checkbox"
                    name="send"
                    value={i.id}
                    defaultChecked={i.fit !== "maybe"}
                    className="mt-1 h-5 w-5 shrink-0 accent-ink"
                    aria-label={`Send a pass to ${i.first_name}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/people/${i.person_id}`} className="font-semibold hover:underline">
                        {i.first_name}
                      </Link>
                      {i.neighborhood && <span className="text-[13px] text-stone">{i.neighborhood}</span>}
                      {i.fit && <Pill tone={fitTone[i.fit] ?? "grey"}>{i.fit} fit</Pill>}
                      {i.events_attended === 0 && <Pill tone="amber">first-timer</Pill>}
                    </div>
                    <textarea name={`reason_${i.id}`} defaultValue={i.reason} rows={2} className="input mt-2 resize-y text-[15px]" />
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13px] text-stone">
                        {i.admin_note}
                        {i.pair_hint ? ` · ${i.pair_hint}` : ""}
                      </p>
                      <Button name="intent" value={`dismiss:${i.id}`} className="btn-quiet text-[13px]">
                        Remove
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            {suggested.length > 0 && (
              <div className="mt-4 border-t border-line pt-4">
                <Button name="intent" value="send" pendingText="Sending…">
                  Send passes to everyone ticked
                </Button>
              </div>
            )}
          </ActionForm>
        </Section>
      )}

      {live && addable.length > 0 && (
        <Section title="Add someone by hand" sub="Know someone who'd love this? Add them to the suggestions with your own reason.">
          <ActionForm action={addPersonAction.bind(null, id)} className="grid gap-3 sm:grid-cols-[220px_1fr_auto] sm:items-start">
            <select name="person_id" className="input" defaultValue="">
              <option value="" disabled>
                Pick a member
              </option>
              {addable.map((p: Person) => (
                <option key={p.id} value={p.id}>
                  {p.first_name} · {[p.neighborhood, p.city].filter(Boolean).join(", ") || "no area"}
                </option>
              ))}
            </select>
            <input name="reason" className="input" placeholder="The one line they'll see, e.g. You said you wanted…" />
            <Button className="btn-secondary h-[50px]">Add</Button>
          </ActionForm>
        </Section>
      )}

      {accepted.some((i) => i.walk_in_together) && (
        <Section
          title="Walk in together"
          sub="Pairing texts each person the other's first name and where to meet, 10 minutes early. Nobody's number is shared."
        >
          <ActionForm action={pairAction.bind(null, id)}>
            <ul className="mb-4 grid gap-1.5 text-[15px]">
              {accepted
                .filter((i) => i.walk_in_together)
                .map((i) => {
                  const buddy = accepted.find((x) => x.id === i.buddy_invite_id);
                  return (
                    <li key={i.id}>
                      <span className="font-semibold">{i.first_name}</span>{" "}
                      <span className="text-stone">{buddy ? `is paired with ${buddy.first_name}` : "is waiting for a buddy"}</span>
                    </li>
                  );
                })}
            </ul>
            {waitingForBuddy.length > 0 && <Button pendingText="Pairing…">Pair them up now</Button>}
          </ActionForm>
        </Section>
      )}

      <Section title={`Passes (${sent.length})`} sub="Mark who actually came after the event. Their replies to the follow-up text fill this in too.">
        {sent.length === 0 ? (
          <Empty>No passes sent yet.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {sent.map((i) => (
              <PassRow key={i.id} i={i} all={sent} />
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

function Info({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-[13px] font-medium text-stone">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line">{children}</dd>
    </div>
  );
}

function SmsPreview({ invite, event }: { invite: InviteWithPerson; event: NonNullable<Awaited<ReturnType<typeof getEvent>>> }) {
  const text = sms.pass({ first_name: invite.first_name } as Person, event, invite.reason, invite.token);
  return (
    <div className="mb-5 rounded-2xl bg-soft p-4">
      <p className="mb-2 text-[12px] font-semibold tracking-wide text-stone uppercase">What {invite.first_name} will get</p>
      <p className="max-w-md rounded-2xl rounded-bl-md bg-white px-4 py-3 text-[14px] leading-relaxed whitespace-pre-line shadow-sm">{text}</p>
    </div>
  );
}

function PassRow({ i, all }: { i: InviteWithPerson; all: InviteWithPerson[] }) {
  const buddy = i.buddy_invite_id ? all.find((x) => x.id === i.buddy_invite_id) : null;
  const decline = DECLINE_REASONS.find((r) => r.value === i.decline_reason)?.label;
  return (
    <li className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/people/${i.person_id}`} className="font-semibold hover:underline">
            {i.first_name}
          </Link>
          <Pill tone={statusTone[i.status]}>{i.status}</Pill>
          {i.walk_in_together && <Pill tone="plum">{buddy ? `with ${buddy.first_name}` : "wants a buddy"}</Pill>}
          {i.attendance && <Pill tone={i.attendance === "attended" ? "green" : "red"}>{i.attendance === "attended" ? "went" : "no-show"}</Pill>}
          {i.feedback && <Pill tone={i.feedback === "loved" ? "green" : i.feedback === "ok" ? "blue" : "grey"}>{feedbackLabel[i.feedback]}</Pill>}
          {i.wants_again && <Pill tone="ink">wants to go again</Pill>}
        </div>
        <p className="mt-1 truncate text-[13px] text-stone">
          “{i.reason}”{decline ? ` · Passed: ${decline}` : ""}
        </p>
        <a href={passUrl(i.token)} target="_blank" rel="noreferrer" className="text-[13px] text-harbour hover:underline">
          Open their pass ↗
        </a>
      </div>
      {(i.status === "accepted" || i.attendance) && (
        <div className="flex shrink-0 gap-2">
          <form action={attendanceAction.bind(null, i.id, i.attendance === "attended" ? null : "attended")}>
            <Button className={`btn-sm ${i.attendance === "attended" ? "btn-primary" : "btn-secondary"}`}>Went</Button>
          </form>
          <form action={attendanceAction.bind(null, i.id, i.attendance === "no_show" ? null : "no_show")}>
            <Button className={`btn-sm ${i.attendance === "no_show" ? "btn-primary" : "btn-secondary"}`}>No-show</Button>
          </form>
        </div>
      )}
    </li>
  );
}
