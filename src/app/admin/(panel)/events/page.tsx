import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Empty, PageTitle, Pill, Skeleton, statusTone } from "@/components/admin/ui";
import { listEvents } from "@/lib/repo";
import { fmtWhen, tzOf } from "@/lib/time";

export default function EventsPage() {
  return (
    <>
      <PageTitle
        title="Events"
        sub="Plans from hosts, and plans you add yourself."
        actions={
          <Link href="/admin/events/new" className="btn-primary btn-sm">
            New event
          </Link>
        }
      />
      <Suspense fallback={<Skeleton rows={5} />}>
        <EventList />
      </Suspense>
    </>
  );
}

async function EventList() {
  await connection();
  const events = await listEvents();
  if (!events.length) return <Empty>No events yet. Add one, or share the /host page with someone who hosts.</Empty>;
  const now = new Date();
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-[14px]">
        <thead className="border-b border-line text-[12px] tracking-wide text-stone uppercase">
          <tr>
            <th className="px-5 py-3 font-semibold">Event</th>
            <th className="px-3 py-3 font-semibold">When</th>
            <th className="px-3 py-3 font-semibold">Status</th>
            <th className="px-3 py-3 text-right font-semibold">Sent</th>
            <th className="px-3 py-3 text-right font-semibold">Going</th>
            <th className="px-5 py-3 text-right font-semibold">Went</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {events.map((e) => (
            <tr key={e.id} className={e.starts_at < now ? "text-stone" : ""}>
              <td className="px-5 py-3">
                <Link href={`/admin/events/${e.id}`} className="font-semibold text-ink hover:underline">
                  {e.title}
                </Link>
                <div className="text-[13px] text-stone">
                  {e.host_name}
                  {e.city ? ` · ${e.city}` : ""}
                  {e.venue_name ? ` · ${e.venue_name}` : ""}
                </div>
              </td>
              <td className="px-3 py-3 whitespace-nowrap">{fmtWhen(e.starts_at, tzOf(e))}</td>
              <td className="px-3 py-3">
                <Pill tone={statusTone[e.status]}>{e.status}</Pill>
              </td>
              <td className="px-3 py-3 text-right tabular-nums">{e.sent}</td>
              <td className="px-3 py-3 text-right tabular-nums">
                {e.accepted}
                {e.newcomer_spots ? <span className="text-stone"> / {e.newcomer_spots}</span> : null}
              </td>
              <td className="px-5 py-3 text-right tabular-nums">{e.attended}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
