import Link from "next/link";
import { redirect } from "next/navigation";
import { adminCall, isAdmin } from "../../admin.ts";
import { Act, Fill } from "../act.tsx";
import { addSource, sourceAction } from "../actions.ts";
import { when } from "../format.ts";

export const dynamic = "force-dynamic";

// GET /admin/sources as JSON (packages/agent/src/db.ts, SourceRow).
export interface Source {
  id: string;
  name: string;
  url: string;
  city: string;
  timezone: string;
  status: string;
  approvedAt: string | null;
  lastFetchedAt: string | null;
  lastError: string | null;
  comingPlans: number;
}

const STATUS: Record<string, string> = {
  proposed: "proposed: imported, and each plan waits for you",
  approved: "approved: its plans may answer a member at once",
  off: "off: not imported, its plans hidden",
};

/**
 * Sources (design 0005, section 4; decision 0036): each named feed, approved once. The import
 * runs once a day, so a new source shows its plans the morning after.
 */
export default async function SourcesPage() {
  if (!(await isAdmin())) redirect("/");
  const res = await adminCall("/admin/sources");
  const sources = res.ok ? ((await res.json()) as Source[]) : [];
  return (
    <main>
      <p>
        <Link href="/">Inbox</Link> · <Link href="/series">Series</Link> ·{" "}
        <Link href="/plans">Plans you typed in</Link>
      </p>
      <h1>Sources</h1>
      {!res.ok && (
        <p role="alert">The agent answered {res.status}. Try again, or look at its log.</p>
      )}
      <ul>
        {sources.map((s) => (
          <li key={s.id}>
            <Link href={`/sources/${s.id}`}>{s.name}</Link>, {s.city} (
            {STATUS[s.status] ?? s.status})
            <br />
            {s.url}
            <br />
            {s.comingPlans} to come;{" "}
            {s.lastFetchedAt ? `last read ${when(s.lastFetchedAt)}` : "not read yet"}
            {s.lastError && <span role="alert"> The last read failed: {s.lastError}</span>}
            <br />
            {s.status === "proposed" && (
              <Act action={sourceAction.bind(null, s.id, "approve")} label="Approve" />
            )}{" "}
            {/* Stays on a source that is off: again closes any offer the first press missed. */}
            <Act action={sourceAction.bind(null, s.id, "off")} label="Switch off" />
          </li>
        ))}
      </ul>

      <h2>Add a source</h2>
      <Fill action={addSource} label="Add as proposed">
        <p>
          <label>
            Name <input name="name" required maxLength={100} />
          </label>{" "}
          <label>
            iCal address (https) <input name="url" type="url" required size={50} />
          </label>
        </p>
        <p>
          <label>
            City <input name="city" required defaultValue="Vancouver" />
          </label>{" "}
          <label>
            Time zone, for times that carry none{" "}
            <input name="timezone" required defaultValue="America/Vancouver" />
          </label>
        </p>
      </Fill>
    </main>
  );
}
