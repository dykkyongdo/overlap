import { adminCall, isAdmin } from "../admin.ts";
import { logout } from "./actions.ts";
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
  held: { id: string; firstName: string; body: string; createdAt: string }[];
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

const KINDS: Record<string, string> = {
  felt_unsafe: "Felt unsafe",
  harassment: "Harassment",
  uncomfortable: "Uncomfortable",
  no_show: "No-show",
  other: "Other",
  block: "Block request",
};

// ponytail: reports and held replies in Vancouver time, the only city; the owner's own zone
// when there's a second one.
const when = (iso: string, timeZone = "America/Vancouver") =>
  new Date(iso).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone });

function ReportItem({ r }: { r: Report }) {
  return (
    <li>
      <strong>{KINDS[r.kind] ?? r.kind}</strong> from {r.firstName ?? "a member who has left"},{" "}
      {when(r.createdAt)}
      {r.step && " (still answering)"}
      {r.aboutPersonId && " (resolved, not yet handled)"}
    </li>
  );
}

// Design 0004, section 6: reports ("felt unsafe" first, as the agent sorts them), block
// requests, held replies, suggested passes. S2.5 adds the buttons, each report's own page
// (GET /admin/reports/:id) and the texts a held reply answers; introductions join in S4.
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

  return (
    <main>
      <h1>Inbox</h1>
      <form action={logout}>
        <button type="submit">Log out</button>
      </form>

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

      <h2>Held replies ({inbox.held.length})</h2>
      <ul>
        {inbox.held.map((h) => (
          <li key={h.id}>
            To {h.firstName}, {when(h.createdAt)}: <q>{h.body}</q>
          </li>
        ))}
      </ul>

      <h2>Suggested passes ({inbox.passes.length})</h2>
      <ul>
        {inbox.passes.map((p) => (
          <li key={p.id}>
            {p.firstName}: <strong>{p.title}</strong>, {when(p.startsAt, p.timezone)}
            {p.asked && " (they asked)"}: <q>{p.reason}</q>
          </li>
        ))}
      </ul>
    </main>
  );
}
