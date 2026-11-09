import type { Metadata } from "next";
import { HostForm } from "./HostForm";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";

export const metadata: Metadata = { title: "Host something" };

const points = [
  ["You post it once", "No profile to keep up, no feed to feed."],
  ["We find the fit", "Your agent sends a pass only to people it genuinely fits, with the reason why."],
  ["They come back", "First-timers get walked in with someone, then a nudge to come again."],
];

export default function HostPage() {
  return (
    <>
      <SiteHeader cta={false} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-6 pb-20 sm:px-8 lg:pt-12">
        <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">For hosts</p>
            <h1 className="display mt-4 text-[44px] leading-[1.04] font-semibold text-balance sm:text-[56px]">
              Get the right people at the door.
            </h1>
            <p className="mt-5 text-[18px] leading-relaxed text-stone">
              A run club, a supper club, a pottery night, five people and a board game. Anyone can host.
            </p>
            <ul className="mt-10 grid gap-6">
              {points.map(([t, b]) => (
                <li key={t} className="border-l-2 border-ink pl-4">
                  <p className="display text-[20px] font-semibold">{t}</p>
                  <p className="mt-1 text-[16px] text-stone">{b}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-6 sm:p-10">
            <HostForm />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
