import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { replyAction } from "../../actions";
import { ActionForm, Button } from "@/components/admin/ActionForm";
import { Empty, PageTitle, Pill, Section, Skeleton } from "@/components/admin/ui";
import { prettyPhone } from "@/lib/phone";
import { inbox } from "@/lib/repo";
import { fmtWhen } from "@/lib/time";

export default function InboxPage() {
  return (
    <>
      <PageTitle
        title="Inbox"
        sub="Replies the agent handled on its own are marked with what it did. Anything it wasn't sure about waits here for you, usually with a draft reply."
      />
      <Suspense fallback={<Skeleton rows={6} />}>
        <InboxContent />
      </Suspense>
    </>
  );
}

async function InboxContent() {
  await connection();
  const all = await inbox(300);
  const waiting = all.filter((m) => m.needs_reply);
  const recent = all.filter((m) => !m.needs_reply).slice(0, 80);

  return (
    <>
      <Section title={`Needs you (${waiting.length})`}>
        {waiting.length === 0 ? (
          <Empty>All caught up. Nothing you need to do right now.</Empty>
        ) : (
          <ul className="grid gap-4">
            {waiting.map((m) => (
              <li key={m.id} className="rounded-2xl border border-line p-4">
                <div className="flex flex-wrap items-center gap-2 text-[14px]">
                  {m.person_id ? (
                    <Link href={`/admin/people/${m.person_id}`} className="font-semibold hover:underline">
                      {m.first_name}
                    </Link>
                  ) : (
                    <span className="font-semibold">{prettyPhone(m.phone)}</span>
                  )}
                  <span className="text-stone">{fmtWhen(m.created_at)}</span>
                  {m.ai_intent && <Pill tone="plum">{m.ai_intent.replace("_", " ")}</Pill>}
                </div>
                <p className="mt-2 max-w-xl rounded-2xl rounded-bl-md bg-soft px-4 py-2.5 text-[15px] whitespace-pre-line">{m.body}</p>
                {m.ai_summary && <p className="mt-2 text-[13px] text-stone">Agent: {m.ai_summary}</p>}
                {m.person_id ? (
                  <ActionForm action={replyAction.bind(null, m.id, m.person_id)} className="mt-3">
                    <textarea
                      name="body"
                      rows={2}
                      defaultValue={m.ai_suggested_reply ?? ""}
                      placeholder="Write a reply…"
                      className="input resize-y text-[15px]"
                    />
                    <div className="mt-2 flex gap-2">
                      <Button name="intent" value="send" className="btn-primary btn-sm" pendingText="Sending…">
                        Send reply
                      </Button>
                      <Button name="intent" value="done" className="btn-secondary btn-sm">
                        Mark handled
                      </Button>
                    </div>
                  </ActionForm>
                ) : (
                  <ActionForm action={replyAction.bind(null, m.id, "")} className="mt-3">
                    <p className="text-[13px] text-stone">Not a member yet. They were sent the sign-up link automatically.</p>
                    <Button name="intent" value="done" className="btn-secondary btn-sm mt-2">
                      Mark handled
                    </Button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Recent texts">
        {recent.length === 0 ? (
          <Empty>No texts yet.</Empty>
        ) : (
          <ul className="divide-y divide-line text-[14px]">
            {recent.map((m) => (
              <li key={m.id} className="grid gap-1 py-2.5 sm:grid-cols-[150px_120px_1fr] sm:gap-4">
                <span className="text-stone">{fmtWhen(m.created_at)}</span>
                <span className="font-medium">
                  {m.direction === "out" ? "→ " : "← "}
                  {m.person_id ? (
                    <Link href={`/admin/people/${m.person_id}`} className="hover:underline">
                      {m.first_name}
                    </Link>
                  ) : (
                    prettyPhone(m.phone)
                  )}
                </span>
                <span className="min-w-0">
                  <span className="line-clamp-2">{m.body}</span>
                  <span className="mt-0.5 flex flex-wrap gap-1.5">
                    {m.kind && <Pill>{m.kind}</Pill>}
                    {m.status === "dry_run" && <Pill tone="amber">dry run</Pill>}
                    {m.ai_summary && <Pill tone="plum">{m.ai_summary}</Pill>}
                    {m.error && <Pill tone="red">failed</Pill>}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
