import Link from "next/link";
import { adminCall, isAdmin } from "../admin.ts";
import { Act } from "./act.tsx";
import { decideIntro, decidePass, heldReply, logout } from "./actions.ts";
import { KINDS, when } from "./format.ts";
import { Login } from "./login.tsx";

// Rendered per request: no prerender, so nothing here reads build-time bindings (research 18).
export const dynamic = "force-dynamic";

// GET /admin/inbox as JSON (packages/agent/src/db.ts, Inbox): dates arrive as strings.
interface Report {
  id: string;
  kind: string;
  step: string | null;
  createdAt: string;
  firstName: string | null;
  aboutPersonId: string | null;
}
interface Inbox {
  reports: Report[];
  // `intros` and `texts` are missing for the minutes a deploy has the new page and the old agent.
  intros?: {
    id: string;
    askerName: string;
    otherName: string;
    title: string;
    startsAt: string;
    timezone: string;
  }[];
  held: { id: string; firstName: string; body: string; createdAt: string; texts?: string[] }[];
  passes: {
    id: string;
    firstName: string;
    title: string;
    startsAt: string;
    timezone: string;
    reason: string;
    asked: boolean;
  }[];
}

function ReportItem({ r }: { r: Report }) {
  return (
    <li>
      <Link href={`/reports/${r.id}`}>{KINDS[r.kind] ?? r.kind}</Link> from{" "}
      {r.firstName ?? "a member who has left"}, {when(r.createdAt)}
      {r.step && " (still answering)"}
      {r.aboutPersonId && " (resolved, not yet handled)"}
    </li>
  );
}

// Design 0004, section 6: reports ("felt unsafe" first, as the agent sorts them), block
// requests, introductions, held replies, suggested passes. A report opens to its own page.
export default async function Home() {
  if (!(await isAdmin())) {
    return (
      <main>
        <h1>overlap</h1>
        <Login />
      </main>
    );
  }
  const res = await adminCall("/admin/inbox");
  if (!res.ok) {
    return (
      <main>
        <h1>Inbox</h1>
        <p role="alert">The agent answered {res.status}. Try again, or look at its log.</p>
      </main>
    );
  }
  const inbox = (await res.json()) as Inbox;
  const reports = inbox.reports.filter((r) => r.kind !== "block");
  const blocks = inbox.reports.filter((r) => r.kind === "block");
  const intros = inbox.intros ?? [];

  return (
    <main>
      <h1>Inbox</h1>
      <form action={logout}>
        <button type="submit">Log out</button>
      </form>
      <p>
        <Link href="/sources">Sources</Link> · <Link href="/plans">Plans you typed in</Link>
      </p>

      <h2>Reports ({reports.length})</h2>
      <ul>
        {reports.map((r) => (
          <ReportItem key={r.id} r={r} />
        ))}
      </ul>

      <h2>Block requests ({blocks.length})</h2>
      <ul>
        {blocks.map((r) => (
          <ReportItem key={r.id} r={r} />
        ))}
      </ul>

      <h2>Introductions ({intros.length})</h2>
      <ul>
        {intros.map((i) => (
          <li key={i.id}>
            {i.askerName} asked for company; {i.otherName} may be free: <strong>{i.title}</strong>,{" "}
            {when(i.startsAt, i.timezone)}{" "}
            <Act action={decideIntro.bind(null, i.id, "approve")} label="Approve" />{" "}
            <Act action={decideIntro.bind(null, i.id, "reject")} label="Reject" />
          </li>
        ))}
      </ul>

      <h2>Held replies ({inbox.held.length})</h2>
      <ul>
        {inbox.held.map((h) => (
          <li key={h.id}>
            To {h.firstName}, {when(h.createdAt)}
            <br />
            They wrote:{" "}
            {h.texts?.length
              ? // biome-ignore lint/suspicious/noArrayIndexKey: fixed per render, and the same text can come twice
                h.texts.map((t, i) => <q key={`${i}:${t}`}>{t} </q>)
              : "(nothing in the hour before)"}
            <br />
            The draft: <q>{h.body}</q>{" "}
            <Act action={heldReply.bind(null, h.id, "send")} label="Send" />{" "}
            <Act action={heldReply.bind(null, h.id, "discard")} label="Discard" />
          </li>
        ))}
      </ul>

      <h2>Suggested passes ({inbox.passes.length})</h2>
      <ul>
        {inbox.passes.map((p) => (
          <li key={p.id}>
            {p.firstName}: <strong>{p.title}</strong>, {when(p.startsAt, p.timezone)}
            {p.asked && " (they asked)"}: <q>{p.reason}</q>{" "}
            <Act action={decidePass.bind(null, p.id, "approve")} label="Approve" />{" "}
            <Act action={decidePass.bind(null, p.id, "reject")} label="Reject" />
          </li>
        ))}
      </ul>
    </main>
  );
}
