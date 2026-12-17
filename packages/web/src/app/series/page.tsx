import Link from "next/link";
import { redirect } from "next/navigation";
import { adminCall, isAdmin } from "../../admin.ts";
import { Act, Fill } from "../act.tsx";
import { addSeries, seriesAction } from "../actions.ts";
import { when } from "../format.ts";

export const dynamic = "force-dynamic";

// GET /admin/series as JSON (packages/agent/src/db.ts, SeriesRow).
export interface Series {
  id: string;
  title: string;
  city: string;
  timezone: string;
  venue: string;
  meetPoint: string;
  weekday: number;
  startsAt: string;
  minutes: number;
  capacity: number;
  status: string;
  nextSession: string | null;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const STATUS: Record<string, string> = {
  active: "active: each night's import makes its next session",
  paused: "paused: no new sessions; the ones made go ahead",
  ended: "ended",
};

/**
 * Series (design 0006, section 5): overlap's own weekly plans, entered once. The import runs once
 * a day, so a new series shows its next session the morning after. A session is a plan with no
 * source: switch one off under Plans you typed in.
 */
export default async function SeriesPage() {
  if (!(await isAdmin())) redirect("/");
  const res = await adminCall("/admin/series");
  const series = res.ok ? ((await res.json()) as Series[]) : [];
  return (
    <main>
      <p>
        <Link href="/">Inbox</Link> · <Link href="/sources">Sources</Link> ·{" "}
        <Link href="/plans">Plans you typed in</Link>
      </p>
      <h1>Series</h1>
      {!res.ok && (
        <p role="alert">The agent answered {res.status}. Try again, or look at its log.</p>
      )}
      <ul>
        {series.map((s) => (
          <li key={s.id}>
            {s.title}: {DAYS[s.weekday]}s at {s.startsAt} for {s.minutes} min, {s.capacity} people (
            {STATUS[s.status] ?? s.status})
            <br />
            {s.venue}; meet at {s.meetPoint}. {s.city}, {s.timezone}
            <br />
            {s.nextSession ? `Next: ${when(s.nextSession, s.timezone)}` : "No session made yet"}
            <br />
            {s.status === "active" && (
              <Act action={seriesAction.bind(null, s.id, "pause")} label="Pause" />
            )}
            {s.status === "paused" && (
              <Act action={seriesAction.bind(null, s.id, "resume")} label="Resume" />
            )}{" "}
            {s.status !== "ended" && (
              <Act action={seriesAction.bind(null, s.id, "end")} label="End for good" />
            )}
          </li>
        ))}
      </ul>

      <h2>Add a series</h2>
      <Fill action={addSeries} label="Add the series">
        <p>
          <label>
            Title <input name="title" required maxLength={200} />
          </label>
        </p>
        <p>
          <label>
            Every{" "}
            <select name="weekday" required defaultValue="4">
              {DAYS.map((day, i) => (
                <option key={day} value={i}>
                  {day}
                </option>
              ))}
            </select>
          </label>{" "}
          <label>
            at <input name="startsAt" type="time" required />
          </label>{" "}
          <label>
            for <input name="minutes" type="number" required min={1} max={1440} step={1} /> minutes
          </label>{" "}
          <label>
            Group size <input name="capacity" type="number" required min={1} step={1} />
          </label>
        </p>
        <p>
          <label>
            Venue <input name="venue" required maxLength={300} />
          </label>{" "}
          <label>
            Meeting point: where exactly people find each other{" "}
            <input name="meetPoint" required maxLength={300} />
          </label>
        </p>
        <p>
          <label>
            City <input name="city" required defaultValue="Vancouver" />
          </label>{" "}
          <label>
            Time zone <input name="timezone" required defaultValue="America/Vancouver" />
          </label>
        </p>
        <p>
          <label>
            Tags, with commas <input name="tags" />
          </label>
        </p>
        <p>
          <label>
            Description
            <br />
            <textarea name="description" rows={4} cols={60} maxLength={4000} />
          </label>
        </p>
      </Fill>
    </main>
  );
}
