import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { adminCall, isAdmin } from "../../../admin.ts";
import { type Plan, Plans } from "../../plans/list.tsx";
import type { Source } from "../page.tsx";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One source's coming plans, each with its "switch off" (design 0005, section 4). */
export default async function SourcePage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect("/");
  const { id } = await params;
  // Checked as the actions check theirs: nothing from the address shapes the path.
  if (!UUID.test(id)) notFound();
  const [all, res] = await Promise.all([
    adminCall("/admin/sources"),
    adminCall(`/admin/sources/${id}/plans`),
  ]);
  const source = all.ok ? ((await all.json()) as Source[]).find((s) => s.id === id) : undefined;
  if (all.ok && !source) notFound();
  return (
    <main>
      <p>
        <Link href="/sources">Sources</Link>
      </p>
      <h1>{source?.name ?? "A source"}</h1>
      {source && <p>{source.status}</p>}
      {res.ok ? (
        <Plans plans={(await res.json()) as Plan[]} />
      ) : (
        <p role="alert">The agent answered {res.status}. Try again, or look at its log.</p>
      )}
    </main>
  );
}
