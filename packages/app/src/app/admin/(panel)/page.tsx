import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { runDailyAction } from "../actions";
import { ActionForm, Button } from "@/components/admin/ActionForm";
import { Empty, PageTitle, Pill, Section, Skeleton, Stat, pct, statusTone } from "@/components/admin/ui";
import { listEvents, metrics } from "@/lib/repo";
import { fmtWhen, tzOf } from "@/lib/time";

export default function Dashboard() {
  return (
    <>
      <PageTitle
        title="Dashboard"
        sub="The pilot, in one place. The number that matters most: do people come back?"
        actions={
          <ActionForm action={runDailyAction}>
            <Button className="btn-secondary btn-sm" pendingText="Running…">
              Run daily jobs now
            </Button>
          </ActionForm>
        }
      />
      <Suspense fallback={<Skeleton rows={4} />}>
        <DashboardContent />
      </Suspense>
    </>
  );
}

async function DashboardContent() {
  await connection();
  const [m, events] = await Promise.all([metrics(), listEvents()]);
  const upcoming = events.filter((e) => e.starts_at > new Date() && e.status !== "cancelled").slice(0, 6);
  const pending = events.filter((e) => e.status === "pending");
  const feedbackTotal = m.feedbackLoved + m.feedbackOk + m.feedbackNot;

  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          accent
          label="Came back"
          value={pct(m.returners, m.firstTimers)}
          hint={`${m.returners} of ${m.firstTimers} who went once went again. Aim for 40%+.`}
        />
        <Stat label="Said yes" value={pct(m.accepted, m.passesSent)} hint={`${m.accepted} of ${m.passesSent} passes`} />
        <Stat label="Showed up" value={pct(m.attended, m.attended + m.noShows)} hint={`${m.attended} went · ${m.noShows} no-shows`} />
        <Stat label="Loved it" value={pct(m.feedbackLoved, feedbackTotal)} hint={`${m.wantsAgain} asked to go again`} />
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Members" value={m.activePeople} hint={`${m.joinedThisWeek} joined this week · ${m.people} total`} />
        <Stat label="Upcoming live events" value={m.liveEvents} hint={m.pendingEvents ? `${m.pendingEvents} waiting for review` : "None waiting for review"} />
        <Link href="/admin/inbox" className="block">
          <Stat label="Texts that need you" value={m.needsReply} hint="Open the inbox →" />
        </Link>
      </div>

      {pending.length > 0 && (
        <Section title="Hosts waiting for review" sub="Check each plan, then approve it to start matching.">
          <ul className="divide-y divide-line">
            {pending.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-4 py-3">
                <div>
                  <Link href={`/admin/events/${e.id}`} className="font-semibold hover:underline">
                    {e.title}
                  </Link>
                  <p className="text-[14px] text-stone">
                    {fmtWhen(e.starts_at, tzOf(e))} · {e.host_name}{e.city ? ` · ${e.city}` : ""}
                  </p>
                </div>
                <Link href={`/admin/events/${e.id}`} className="btn-secondary btn-sm">
                  Review
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        title="Coming up"
        actions={
          <Link href="/admin/events/new" className="btn-primary btn-sm">
            New event
          </Link>
        }
      >
        {upcoming.length === 0 ? (
          <Empty>No upcoming events. Add one, or share /host with a host.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {upcoming.map((e) => (
              <li key={e.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Link href={`/admin/events/${e.id}`} className="truncate font-semibold hover:underline">
                      {e.title}
                    </Link>
                    <Pill tone={statusTone[e.status]}>{e.status}</Pill>
                  </div>
                  <p className="text-[14px] text-stone">
                    {fmtWhen(e.starts_at, tzOf(e))}
                    {e.venue_name ? ` · ${e.venue_name}` : ""}
                    {e.city ? ` · ${e.city}` : ""}
                  </p>
                </div>
                <div className="flex gap-2 text-[13px]">
                  {e.suggested > 0 && <Pill tone="plum">{e.suggested} suggested</Pill>}
                  <Pill tone="blue">{e.sent} sent</Pill>
                  <Pill tone="green">
                    {e.accepted} going{e.newcomer_spots ? ` / ${e.newcomer_spots}` : ""}
                  </Pill>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
