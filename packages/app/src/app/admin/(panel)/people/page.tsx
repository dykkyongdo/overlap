import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Empty, PageTitle, Pill, Skeleton, statusTone } from "@/components/admin/ui";
import { listPeople } from "@/lib/repo";
import { fmtDate } from "@/lib/time";

export default function PeoplePage() {
  return (
    <>
      <PageTitle title="People" sub="Everyone who told their agent what they're into." />
      <Suspense fallback={<Skeleton rows={6} />}>
        <PeopleTable />
      </Suspense>
    </>
  );
}

async function PeopleTable() {
  await connection();
  const people = await listPeople();
  if (!people.length) return <Empty>Nobody yet. Share your link, or load sample data from Setup to try things out.</Empty>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-[14px]">
        <thead className="border-b border-line text-[12px] tracking-wide text-stone uppercase">
          <tr>
            <th className="px-5 py-3 font-semibold">Name</th>
            <th className="px-3 py-3 font-semibold">Into</th>
            <th className="px-3 py-3 font-semibold">Status</th>
            <th className="px-3 py-3 text-right font-semibold">Passes</th>
            <th className="px-3 py-3 text-right font-semibold">Yes</th>
            <th className="px-3 py-3 text-right font-semibold">Went</th>
            <th className="px-5 py-3 text-right font-semibold">Joined</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {people.map((p) => (
            <tr key={p.id}>
              <td className="px-5 py-3">
                <Link href={`/admin/people/${p.id}`} className="font-semibold hover:underline">
                  {p.first_name}
                </Link>
                <div className="text-[13px] text-stone">{[p.city, p.neighborhood].filter(Boolean).join(" · ") || "–"}</div>
              </td>
              <td className="max-w-[320px] px-3 py-3 text-stone">
                <span className="line-clamp-2">{p.interests.join(", ") || p.about || "–"}</span>
              </td>
              <td className="px-3 py-3">
                <Pill tone={statusTone[p.status]}>{p.status}</Pill>
              </td>
              <td className="px-3 py-3 text-right tabular-nums">{p.sent}</td>
              <td className="px-3 py-3 text-right tabular-nums">{p.accepted}</td>
              <td className="px-3 py-3 text-right tabular-nums">{p.attended}</td>
              <td className="px-5 py-3 text-right whitespace-nowrap text-stone">{fmtDate(p.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
