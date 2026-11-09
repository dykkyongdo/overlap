import Link from "next/link";
import type { CSSProperties } from "react";
import { JoinForm } from "./JoinForm";
import { ActivityFeed } from "@/components/ActivityFeed";
import { MeetLoop, PassLoop, TellLoop } from "@/components/Loops";
import { PlansMarquee } from "@/components/Marquee";
import { Observe } from "@/components/motion/MotionObserver";
import { RiseWords } from "@/components/motion/RiseWords";
import { Pass } from "@/components/Pass";
import { DeckButtons, PassDeck } from "@/components/PassDeck";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";

// Fixed sample passes so the page can be prerendered. Times are Vancouver time,
// one for each part of the day, so the pass artwork changes as the deck moves.
const SAMPLES = [
  {
    title: "Thursday 5k + coffee",
    reason: "You wanted a running group that stops for coffee, not a race. This one walks the last kilometre.",
    startsAt: new Date("2026-10-23T01:30:00Z"), // Thu 6:30 pm
    where: "Kits Beach, by the lifeguard tower",
    host: "Jordan, Kits Run Social",
    cost: "Free",
    going: 9,
  },
  {
    title: "Co-op board games night",
    reason: "You're always up for board games, and you'd rather learn than win. They teach every game.",
    startsAt: new Date("2026-10-24T04:30:00Z"), // Fri 9:30 pm
    where: "A café on Commercial Drive",
    host: "Priya, Drive Games Night",
    cost: "Free, order a drink",
    going: 12,
  },
  {
    title: "Wheel-throwing for beginners",
    reason: "You wanted to make something with your hands, with other beginners. Nobody here has done it before.",
    startsAt: new Date("2026-10-24T17:00:00Z"), // Sat 10 am
    where: "A studio in Mount Pleasant",
    host: "Ana, Main Street Clay",
    cost: "$25, clay included",
    going: 6,
  },
  {
    title: "Sunday bouldering meetup",
    reason: "You're getting back into climbing. This group meets on Sunday afternoons and welcomes new people.",
    startsAt: new Date("2026-10-25T21:00:00Z"), // Sun 2 pm
    where: "A climbing gym in East Van",
    host: "Leo, East Van Climbers",
    cost: "Day pass, about $22",
    going: 7,
  },
];

const steps = [
  {
    n: "1",
    title: "Tell it once",
    body: "What you're into, when you're free, the kind of people you'd click with. In your own words.",
    color: "bg-harbour",
    loop: <TellLoop />,
  },
  {
    n: "2",
    title: "Get a pass",
    body: "When something genuinely fits, you get a text with one reason why. Tap I'm in, or let it go.",
    color: "bg-ochre",
    loop: <PassLoop />,
  },
  {
    n: "3",
    title: "Walk in together",
    body: "New to it? Your agent can pair you with someone else who's new, so nobody walks in alone.",
    color: "bg-plum",
    loop: <MeetLoop />,
  },
];

const v = (name: string, value: string | number) => ({ [name]: value }) as CSSProperties;

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 overflow-x-clip">
        {/* hero */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pt-6 pb-14 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:pt-6 lg:pb-20">
          <div>
            <p className="eyebrow hero-in" style={v("--d", "0ms")}>
              Early access · opening city by city
            </p>
            <h1 className="display mt-4 text-[44px] leading-[1.02] font-semibold text-balance sm:text-[64px]">
              <RiseWords text="Your people, for the things you love." />
              <span className="text-stone">
                <RiseWords text="Found for you." from={7} />
              </span>
            </h1>
            <p className="hero-in mt-6 max-w-xl text-[18px] leading-relaxed text-stone" style={v("--d", "420ms")}>
              Tell your agent what you&apos;re into, once. It finds the run clubs, supper clubs, games nights and people
              that fit, and texts you a pass. No app to check. No feed. No swiping.
            </p>
            <div className="hero-in mt-8 flex flex-wrap items-center gap-4" style={v("--d", "560ms")}>
              <a href="#join" className="btn-primary h-14 px-8 text-[16px]">
                Tell your agent what you&apos;re into
              </a>
              <Link href="/host" className="btn-quiet group">
                Hosting something?{" "}
                <span className="inline-block transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true">
                  →
                </span>
              </Link>
            </div>
          </div>
          <div className="deck-arrive mx-auto w-full max-w-[380px] lg:[--top-rot:1.5deg]">
            <PassDeck
              name="Maya"
              cards={SAMPLES.map((s, i) => ({
                title: s.title,
                node: (
                  <Pass
                    firstName="Maya"
                    reason={s.reason}
                    title={s.title}
                    startsAt={s.startsAt}
                    timeZone="America/Vancouver"
                    where={s.where}
                    host={s.host}
                    cost={s.cost}
                    going={s.going}
                  >
                    <DeckButtons index={i} />
                  </Pass>
                ),
              }))}
            />
          </div>
        </section>

        {/* the kind of plans it finds */}
        <section className="pb-16" aria-labelledby="plans-label">
          <p id="plans-label" className="mx-auto mb-4 w-full max-w-6xl px-5 text-[15px] text-stone sm:px-8">
            The kind of plans your agent finds
          </p>
          <PlansMarquee />
        </section>

        {/* how it works */}
        <section className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8">
          <div className="grid gap-4 md:grid-cols-3">
            {steps.map((s) => (
              <Observe key={s.n} mode="loop" className="card p-3 pb-7">
                {s.loop}
                <div className="px-4 pt-6">
                  <span className={`inline-flex h-9 w-9 items-center justify-center rounded-full ${s.color} display text-[16px] font-semibold text-fog`}>
                    {s.n}
                  </span>
                  <h3 className="display mt-5 text-[24px] font-semibold">{s.title}</h3>
                  <p className="mt-2 text-[16px] leading-relaxed text-stone">{s.body}</p>
                </div>
              </Observe>
            ))}
          </div>
          <p className="mt-6 text-center text-[15px] text-stone">
            Your agent shares fit, not facts: nobody sees your profile, and nobody gets your number.{" "}
            <Link href="/how-it-works" className="font-medium text-ink underline underline-offset-4">
              See how it works
            </Link>
          </p>
        </section>

        {/* join */}
        <section id="join" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 pb-24 sm:px-8">
          <JoinForm />
        </section>

        {/* hosts */}
        <section className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8">
          <div className="overflow-hidden rounded-[32px] bg-ink p-8 text-fog sm:p-12">
            <div className="grid items-center gap-10 md:grid-cols-[1.15fr_1fr]">
              <div>
                <p className="text-[12px] font-semibold tracking-[0.14em] text-fog/60 uppercase">For hosts</p>
                <h2 className="display mt-3 text-[34px] leading-tight font-semibold sm:text-[42px]">
                  Run a club, a dinner, a games night? Get the right people at the door.
                </h2>
                <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-fog/70">
                  Post your plan once. overlap finds people who&apos;d genuinely love it and sends them a pass, then nudges
                  first-timers to come back. Anyone can host.
                </p>
                <Link
                  href="/host"
                  className="mt-8 inline-flex h-14 items-center rounded-full bg-fog px-8 text-[16px] font-semibold text-ink transition hover:bg-white active:scale-[0.97]"
                >
                  Post a plan
                </Link>
              </div>
              <ActivityFeed />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
