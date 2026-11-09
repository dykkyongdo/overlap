import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { acceptPass, declinePass, giveDeclineReason, toggleTogether } from "./actions";
import { SubmitButton } from "@/components/form";
import { Wordmark } from "@/components/Mark";
import { Pass } from "@/components/Pass";
import { canRespond } from "@/lib/flows";
import { DECLINE_REASONS } from "@/lib/options";
import { acceptedCount, getEvent, getInviteByToken, getPerson } from "@/lib/repo";
import { fmtWhen, tzOf } from "@/lib/time";

export const metadata: Metadata = { title: "Your pass", robots: { index: false, follow: false } };

export default function PassPage({ params }: PageProps<"/p/[token]">) {
  return (
    <main className="mx-auto flex min-h-full w-full max-w-[440px] flex-1 flex-col px-4 pt-6 pb-12">
      <div className="mb-5 flex justify-center">
        <Link href="/">
          <Wordmark />
        </Link>
      </div>
      <Suspense fallback={<div className="h-[620px] w-full animate-pulse rounded-[30px] bg-white/70" />}>
        <PassContent params={params} />
      </Suspense>
    </main>
  );
}

async function PassContent({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const invite = await getInviteByToken(token);
  if (!invite || invite.status === "suggested") notFound();
  const [event, person, going] = await Promise.all([getEvent(invite.event_id), getPerson(invite.person_id), acceptedCount(invite.event_id)]);
  if (!event || !person) notFound();

  const open = canRespond(invite, event);
  const where = [event.venue_name, event.neighborhood || event.city].filter(Boolean).join(" · ") || null;

  return (
    <>
      <Pass
        className="pass-arrive anim-pass"
        firstName={person.first_name}
        reason={invite.reason}
        title={event.title}
        startsAt={event.starts_at}
        timeZone={tzOf(event)}
        where={where}
        address={invite.status === "accepted" ? event.address : null}
        host={event.host_name}
        cost={event.cost}
        going={going}
      >
        {!open && invite.status !== "accepted" && (
          <p className="text-center text-[15px] text-stone">
            {event.status === "cancelled" ? "This one was cancelled. I'll keep looking for you." : "This one has passed. I'll keep looking for you."}
          </p>
        )}

        {open && invite.status === "sent" && (
          <div className="grid gap-4">
            <form action={acceptPass.bind(null, token, false)}>
              <SubmitButton pendingText="Saving…" className="btn-primary h-14 w-full text-[17px]">
                I&apos;m in
              </SubmitButton>
            </form>
            <form action={acceptPass.bind(null, token, true)}>
              <SubmitButton pendingText="Saving…" className="btn-secondary w-full">
                I&apos;m in, pair me with someone new
              </SubmitButton>
            </form>
            <form action={declinePass.bind(null, token)} className="text-center">
              <SubmitButton pendingText="Saving…" className="btn-quiet">
                Not this one
              </SubmitButton>
            </form>
          </div>
        )}

        {invite.status === "accepted" && (
          <div className="grid gap-4">
            <div className="flex items-center gap-3">
              <span className="pop-in flex h-9 w-9 items-center justify-center rounded-full bg-cedar text-fog" aria-hidden="true">
                <svg className="draw-check" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                  <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <div>
                <p className="display text-[20px] leading-tight font-semibold">You&apos;re in.</p>
                <p className="text-[14px] text-stone">I&apos;ll text you the day before. Nothing you need to do right now.</p>
              </div>
            </div>
            {event.meet_point && <p className="rounded-2xl bg-soft px-4 py-3 text-[15px]">Meet: {event.meet_point}</p>}
            <a href={`/p/${token}/calendar`} className="btn-secondary w-full">
              Add to calendar
            </a>
            {open && (
              <form action={toggleTogether.bind(null, token, !invite.walk_in_together)} className="rounded-2xl border border-line p-4">
                <p className="text-[15px] font-semibold">Walk in with someone new?</p>
                <p className="mt-1 text-[14px] text-stone">
                  {invite.buddy_invite_id
                    ? "You've been paired. Check your texts for who to look for."
                    : invite.walk_in_together
                      ? "Yes. If someone else new is going, I'll introduce you two before it starts."
                      : "If someone else new is going, I can introduce you so neither of you walks in alone."}
                </p>
                {!invite.buddy_invite_id && (
                  <SubmitButton pendingText="Saving…" className="btn-secondary btn-sm mt-3">
                    {invite.walk_in_together ? "Actually, I'm fine on my own" : "Yes, pair me"}
                  </SubmitButton>
                )}
              </form>
            )}
            {open && (
              <form action={declinePass.bind(null, token)} className="text-center">
                <SubmitButton pendingText="Saving…" className="btn-quiet text-[14px]">
                  Can&apos;t make it anymore
                </SubmitButton>
              </form>
            )}
          </div>
        )}

        {invite.status === "declined" && (
          <div className="grid gap-4">
            <p className="display text-[20px] font-semibold">No problem. I&apos;ll keep looking.</p>
            {!invite.decline_reason ? (
              <div>
                <p className="mb-3 text-[14px] text-stone">If you tell me why, the next one will fit better. Optional.</p>
                <div className="flex flex-wrap gap-2">
                  {DECLINE_REASONS.map((r) => (
                    <form key={r.value} action={giveDeclineReason.bind(null, token, r.value)}>
                      <SubmitButton pendingText="…" className="chip">
                        {r.label}
                      </SubmitButton>
                    </form>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[14px] text-stone">Thanks, noted.</p>
            )}
            {open && (
              <form action={acceptPass.bind(null, token, false)} className="text-center">
                <SubmitButton pendingText="Saving…" className="btn-quiet text-[14px]">
                  Changed your mind? I&apos;m in
                </SubmitButton>
              </form>
            )}
          </div>
        )}
      </Pass>
      <p className="mt-6 px-4 text-center text-[13px] leading-relaxed text-stone">
        {fmtWhen(event.starts_at, tzOf(event))}, {event.city ? `${event.city} time` : "local time"}. Nobody sees your profile, and your number is never shared. Reply STOP to any text to opt out.
      </p>
    </>
  );
}
