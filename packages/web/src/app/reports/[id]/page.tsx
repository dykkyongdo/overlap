import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { adminCall, isAdmin } from "../../../admin.ts";
import { Act } from "../../act.tsx";
import { handleReport, resolveReport } from "../../actions.ts";
import { KINDS, when } from "../../format.ts";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A held reply was never sent as it stands, so it mustn't read as something overlap said.
const SAID: Record<string, string> = {
  reply_held: "a draft, held for you",
  reply_held_discarded: "a draft, discarded",
};

// GET /admin/reports/:id as JSON (packages/agent/src/db.ts, ReportDetail).
interface Detail {
  report: {
    id: string;
    kind: string;
    step: string | null;
    createdAt: string;
    handledAt: string | null;
    personId: string | null;
    firstName: string | null;
    aboutPersonId: string | null;
    planId: string | null;
    messageSid: string;
    detailsSid: string | null;
    reportsMade: number;
  };
  texts: {
    direction: "in" | "out";
    kind: string;
    body: string;
    sid: string | null;
    createdAt: string;
  }[];
  plans: {
    id: string;
    title: string;
    startsAt: string;
    timezone: string;
    attendees: { id: string; firstName: string; reportsAbout: number }[];
  }[];
}

/**
 * One report (design 0004, section 6): the member's texts around it, both counts (decision
 * 0024), and the people at their recent plans to pick from. Picking records the block and tells
 * nobody. What a person does next is in infra/deploy-runbook.md, "After a report".
 */
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect("/");
  const { id } = await params;
  // Checked as the actions check theirs: nothing from the address shapes the path.
  if (!UUID.test(id)) notFound();
  const res = await adminCall(`/admin/reports/${id}`);
  if (res.status === 404) notFound();
  if (!res.ok) return <p role="alert">The agent answered {res.status}.</p>;
  const { report, texts, plans } = (await res.json()) as Detail;
  const marks: Record<string, string> = { [report.messageSid]: " (opened the report)" };
  if (report.detailsSid) marks[report.detailsSid] = " (says who or what)";
  const about = plans.flatMap((p) => p.attendees).find((a) => a.id === report.aboutPersonId);

  return (
    <main>
      <p>
        <Link href="/">Inbox</Link>
      </p>
      <h1>{KINDS[report.kind] ?? report.kind}</h1>
      <p>
        From {report.firstName ?? "a member who has left"} <small>({report.personId})</small>,{" "}
        {when(report.createdAt)}; reports they have made, this one included: {report.reportsMade}.
        {report.step && " They are still answering."}
        {report.handledAt && ` (handled ${when(report.handledAt)})`}
      </p>

      <h2>Their texts, a day either side</h2>
      <ul>
        {texts.map((t, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the list is fixed per render, and two texts can share a time with no sid
          <li key={`${i}:${t.createdAt}`}>
            {when(t.createdAt)}, {t.direction === "in" ? "them" : (SAID[t.kind] ?? "overlap")}:{" "}
            <q>{t.body}</q>
            {t.sid && <strong>{marks[t.sid]}</strong>}
          </li>
        ))}
      </ul>

      <h2>Who was it about?</h2>
      {report.handledAt && !report.aboutPersonId ? (
        <p>Nobody was picked before it was handled, and a handled report can't be changed.</p>
      ) : report.aboutPersonId ? (
        <p>
          Picked: {about?.firstName ?? "someone"} <small>({report.aboutPersonId})</small>. The two
          are kept apart. A wrong pick is undone by hand (runbook, "After a report").
        </p>
      ) : (
        <Act
          action={resolveReport.bind(null, report.id)}
          label="It was about them: keep them apart"
        >
          {plans.length === 0 && <p>They said yes to no plan in the 30 days before.</p>}
          {plans.map((p) => (
            <fieldset key={p.id}>
              <legend>
                {p.title}, {when(p.startsAt, p.timezone)}
              </legend>
              {p.attendees.length === 0 && "Nobody else said yes."}
              {p.attendees.map((a) => (
                <label key={a.id} style={{ display: "block" }}>
                  <input type="radio" name="about" value={`${p.id}:${a.id}`} required />{" "}
                  {a.firstName} <small>({a.id})</small>, reports about them: {a.reportsAbout}
                </label>
              ))}
            </fieldset>
          ))}
        </Act>
      )}

      {!report.handledAt && (
        <>
          <h2>Done with it?</h2>
          <Act action={handleReport.bind(null, report.id)} label="Mark handled" />
        </>
      )}
    </main>
  );
}
