import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { runDailyAction, seedAction } from "../../actions";
import { ActionForm, Button } from "@/components/admin/ActionForm";
import { PageTitle, Pill, Section, Skeleton } from "@/components/admin/ui";
import { anthropicConfig, appUrl, isProduction, twilioConfig } from "@/lib/config";
import { dbKind } from "@/lib/db";

export default function SetupPage() {
  return (
    <>
      <PageTitle title="Setup" sub="What's connected, and what each missing piece unlocks. Keys go in Vercel → Project → Settings → Environment Variables." />
      <Suspense fallback={<Skeleton rows={5} />}>
        <SetupContent />
      </Suspense>
    </>
  );
}

function Item({ ok, title, children, vars }: { ok: boolean; title: string; children: ReactNode; vars?: string[] }) {
  return (
    <li className="flex gap-4 py-4">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white ${ok ? "bg-cedar" : "bg-ochre"}`}>
        {ok ? "✓" : "!"}
      </span>
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        <div className="mt-1 text-[14px] text-stone">{children}</div>
        {vars && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {vars.map((v) => (
              <code key={v} className="rounded-md bg-soft px-2 py-0.5 text-[12px] text-ink">
                {v}
              </code>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

async function SetupContent() {
  await connection();
  const db = await dbKind();
  const t = twilioConfig();
  const ai = anthropicConfig();
  const url = appUrl();
  const adminSet = Boolean(process.env.ADMIN_PASSWORD);

  return (
    <>
      <Section title="Connections">
        <ul className="divide-y divide-line">
          <Item ok={db === "postgres" || (db === "pglite" && !isProduction)} title={`Database: ${db === "postgres" ? "Postgres" : db === "pglite" ? "local (PGlite, on this computer)" : "not connected"}`} vars={["DATABASE_URL"]}>
            {db === "postgres"
              ? "Connected. Tables are created automatically."
              : "In Vercel, open Storage → Create Database → Neon (free). It adds DATABASE_URL for you. Then redeploy."}
          </Item>
          <Item ok={t.live} title={t.live ? "Texts: live via Twilio" : "Texts: dry run"} vars={["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"]}>
            {t.live
              ? "Real texts are being sent."
              : "Nothing is really sent: texts are saved so you can read them on each person's page. Add your Twilio keys and phone number to go live."}
            <span className="mt-2 block">
              Twilio incoming-message webhook (POST): <code className="rounded bg-soft px-1.5 py-0.5 text-ink">{url}/api/twilio/inbound</code>
            </span>
          </Item>
          <Item ok={ai.enabled} title={ai.enabled ? `Matching: Claude (${ai.model})` : "Matching: simple keywords"} vars={["ANTHROPIC_API_KEY", "ANTHROPIC_MODEL (optional)"]}>
            {ai.enabled
              ? "Claude suggests matches with reasons, and reads free-text replies."
              : "Works, but only matches on keywords and can't read free-text replies. Get a key at console.anthropic.com."}
          </Item>
          <Item ok={adminSet} title={adminSet ? "Admin password: set" : "Admin password: using the local default"} vars={["ADMIN_PASSWORD", "SESSION_SECRET"]}>
            {adminSet ? "Good." : "Locally the password is 'overlap'. In production, admin stays locked until you set ADMIN_PASSWORD."}
          </Item>
          <Item ok={Boolean(process.env.CRON_SECRET)} title="Daily jobs" vars={["CRON_SECRET"]}>
            Once a day (17:00 UTC: morning in North America, evening in Europe), Vercel Cron sends day-before reminders and next-day follow-ups. Texts only go out between 9am and 9pm in each event&apos;s own time zone; anything outside that waits for the next run, or press Run daily jobs now. Set CRON_SECRET so only Vercel can trigger it.
          </Item>
          <Item ok={Boolean(process.env.APP_URL) || url.startsWith("https://")} title={`Public address: ${url}`} vars={["APP_URL (optional)"]}>
            Used in pass links. Set APP_URL if you add your own domain.
          </Item>
        </ul>
      </Section>

      <Section title="Tools">
        <div className="flex flex-wrap gap-6">
          <ActionForm action={runDailyAction}>
            <Button className="btn-secondary" pendingText="Running…">
              Run daily jobs now
            </Button>
            <p className="mt-2 max-w-xs text-[13px] text-stone">Sends any due reminders and follow-ups. Safe to run as often as you like.</p>
          </ActionForm>
          {!isProduction && (
            <ActionForm action={seedAction}>
              <Button className="btn-secondary" pendingText="Loading…">
                Load sample data
              </Button>
              <p className="mt-2 max-w-xs text-[13px] text-stone">14 made-up people and 4 events in Vancouver and Toronto, for trying everything out. Local only.</p>
            </ActionForm>
          )}
        </div>
        <p className="mt-6 text-[13px] text-stone">
          Mode: <Pill>{isProduction ? "production" : "development"}</Pill>
        </p>
      </Section>
    </>
  );
}
