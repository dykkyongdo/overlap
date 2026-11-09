import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { logoutAction } from "../actions";
import { Button } from "@/components/admin/ActionForm";
import { NavLinks, NavList } from "@/components/admin/NavLinks";
import { Wordmark } from "@/components/Mark";
import { anthropicConfig, twilioConfig } from "@/lib/config";
import { needsReplyCount } from "@/lib/repo";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · overlap admin" }, robots: { index: false } };

async function InboxBadge() {
  await connection();
  const n = await needsReplyCount().catch(() => 0);
  if (!n) return null;
  return <span className="rounded-full bg-ochre px-2 text-[12px] font-bold text-white">{n}</span>;
}

function Modes() {
  const sms = twilioConfig().live;
  const ai = anthropicConfig().enabled;
  return (
    <div className="hidden gap-2 text-[12px] lg:grid">
      <span className={`rounded-lg px-2.5 py-1.5 ${sms ? "bg-cedar/10 text-cedar-deep" : "bg-ochre/15 text-[#7a5212]"}`}>
        {sms ? "Texts: live" : "Texts: dry run"}
      </span>
      <span className={`rounded-lg px-2.5 py-1.5 ${ai ? "bg-cedar/10 text-cedar-deep" : "bg-ochre/15 text-[#7a5212]"}`}>
        {ai ? "Matching: Claude" : "Matching: simple"}
      </span>
    </div>
  );
}

export default function PanelLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col gap-6 px-4 py-5 lg:flex-row lg:gap-10 lg:px-8 lg:py-8">
      <aside className="flex shrink-0 flex-col gap-5 lg:sticky lg:top-8 lg:h-[calc(100vh-4rem)] lg:w-52">
        <div className="flex items-center justify-between">
          <Wordmark />
          <form action={logoutAction} className="lg:hidden">
            <Button className="btn-quiet text-[13px]">Log out</Button>
          </form>
        </div>
        <Suspense fallback={<NavList path={null} />}>
          <NavLinks
            inboxBadge={
              <Suspense fallback={null}>
                <InboxBadge />
              </Suspense>
            }
          />
        </Suspense>
        <div className="mt-auto hidden flex-col gap-4 lg:flex">
          <Modes />
          <form action={logoutAction}>
            <Button className="btn-quiet text-[13px]">Log out</Button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
