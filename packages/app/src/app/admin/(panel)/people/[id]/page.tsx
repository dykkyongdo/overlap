import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { saveNotesAction, sendManualSmsAction, setPersonStatusAction, simulateInboundAction } from "../../../actions";
import { ActionForm, Button } from "@/components/admin/ActionForm";
import { Thread } from "@/components/admin/Thread";
import { Empty, PageTitle, Pill, Section, Skeleton, statusTone } from "@/components/admin/ui";
import { isProduction, twilioConfig } from "@/lib/config";
import { prettyPhone } from "@/lib/phone";
import { getPerson, messagesForPerson, personInvites } from "@/lib/repo";
import { fmtDate, fmtWhen, tzOf } from "@/lib/time";

export default function PersonPage({ params }: PageProps<"/admin/people/[id]">) {
  return (
    <Suspense fallback={<Skeleton rows={5} />}>
      <PersonDetail params={params} />
    </Suspense>
  );
}

async function PersonDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const person = await getPerson(id);
  if (!person) notFound();
  const [messages, invites] = await Promise.all([messagesForPerson(id), personInvites(id)]);
  const canSimulate = !(twilioConfig().live && isProduction);

  return (
    <>
      <div className="mb-3">
        <Link href="/admin/people" className="btn-quiet text-[14px]">
          ← People
        </Link>
      </div>
      <PageTitle
        title={person.first_name}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <Pill tone={statusTone[person.status]}>{person.status}</Pill>
            {prettyPhone(person.phone)} · joined {fmtDate(person.created_at)}
          </span>
        }
        actions={
          person.status === "active" ? (
            <form action={setPersonStatusAction.bind(null, id, "paused")}>
              <Button className="btn-secondary btn-sm">Pause passes</Button>
            </form>
          ) : person.status === "paused" ? (
            <form action={setPersonStatusAction.bind(null, id, "active")}>
              <Button className="btn-secondary btn-sm">Resume passes</Button>
            </form>
          ) : (
            <span className="text-[13px] text-stone">Opted out by text. Only they can opt back in (by texting START).</span>
          )
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <div>
          <Section title="What they told their agent">
            <dl className="grid gap-4 text-[15px]">
              <Row label="In their words">{person.about || "–"}</Row>
              <Row label="Into">{person.interests.join(", ") || "–"}</Row>
              <Row label="Free">{person.availability.join(", ") || "–"}</Row>
              <Row label="Likes">{person.formats.join(", ") || "–"}</Row>
              <Row label="City">{person.city || "–"}</Row>
              <Row label="Neighbourhood">{person.neighborhood || "–"}</Row>
              <Row label="Consent">
                <span className="text-[13px] text-stone">
                  {person.sms_consent_at ? `${fmtWhen(person.sms_consent_at)}: ` : ""}
                  {person.consent_text}
                </span>
              </Row>
            </dl>
          </Section>

          <Section title="Your private notes" sub="Only you see these. Claude doesn't.">
            <ActionForm action={saveNotesAction.bind(null, id)}>
              <textarea name="notes" rows={4} defaultValue={person.notes ?? ""} className="input resize-y text-[15px]" />
              <Button className="btn-secondary btn-sm mt-3" pendingText="Saving…">
                Save notes
              </Button>
            </ActionForm>
          </Section>

          <Section title="Passes">
            {invites.length === 0 ? (
              <Empty>No passes yet.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <Link href={`/admin/events/${i.event_id}`} className="font-semibold hover:underline">
                        {i.title}
                      </Link>
                      <p className="text-[13px] text-stone">{fmtWhen(i.starts_at, tzOf(i))}</p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <Pill tone={statusTone[i.status]}>{i.status}</Pill>
                      {i.attendance && <Pill tone={i.attendance === "attended" ? "green" : "red"}>{i.attendance === "attended" ? "went" : "no-show"}</Pill>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div>
          <Section title="Texts">
            <Thread messages={messages} />
            {person.status !== "stopped" && (
              <ActionForm action={sendManualSmsAction.bind(null, id)} className="mt-6 border-t border-line pt-5">
                <label className="field-label" htmlFor="body">Text {person.first_name}</label>
                <textarea id="body" name="body" rows={3} className="input resize-y text-[15px]" placeholder="Write as overlap: plain, warm, short." />
                <Button className="btn-primary btn-sm mt-3" pendingText="Sending…">
                  Send text
                </Button>
              </ActionForm>
            )}
          </Section>

          {canSimulate && (
            <Section
              title="Pretend to be them"
              sub="For testing without a phone: type a reply as if they texted it (try IN, PASS, TOGETHER, 1, AGAIN, or anything in your own words)."
            >
              <ActionForm action={simulateInboundAction.bind(null, id)} className="flex flex-col gap-3 sm:flex-row">
                <input name="body" className="input" placeholder="yeah I'm in! can I bring a friend?" />
                <Button className="btn-secondary h-[50px] shrink-0" pendingText="Handling…">
                  Simulate text
                </Button>
              </ActionForm>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[120px_1fr] sm:gap-4">
      <dt className="text-[13px] font-medium text-stone">{label}</dt>
      <dd className="whitespace-pre-line">{children}</dd>
    </div>
  );
}
