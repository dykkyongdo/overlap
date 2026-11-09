import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { FitDiagram, PairSketch, ProfileSketch, TextThread } from "@/components/Illustrations";
import { Pass } from "@/components/Pass";
import { Observe } from "@/components/motion/MotionObserver";
import { RiseWords } from "@/components/motion/RiseWords";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { StepNav } from "@/components/StepNav";
import { WhereNext } from "@/components/WhereNext";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "Tell your agent what you're into once. It finds plans that genuinely fit, texts you a pass, and can pair you with someone new so you never walk in alone.",
};

// A fixed sample time so the page can be prerendered (Thursday, 6:30 pm in Vancouver).
const SAMPLE_START = new Date("2026-10-23T01:30:00Z");

type StepProps = {
  id: string;
  n: string;
  color: string;
  title: string;
  children: ReactNode;
  points?: string[];
  visual: ReactNode;
  flip?: boolean;
};

function Step({ id, n, color, title, children, points, visual, flip }: StepProps) {
  return (
    <article id={id} className="card scroll-mt-36 overflow-hidden">
      <div className="grid md:grid-cols-2">
        <div className={`flex flex-col justify-center p-7 sm:p-10 ${flip ? "md:order-2" : ""}`}>
          <span className={`display inline-flex h-11 w-11 items-center justify-center rounded-full ${color} text-[16px] font-semibold text-white`}>
            {n}
          </span>
          <h2 className="display mt-5 text-[30px] leading-tight font-semibold sm:text-[36px]">{title}</h2>
          <div className="mt-3 text-[17px] leading-relaxed text-stone">{children}</div>
          {points && (
            <ul className="mt-5 grid gap-2 text-[15px]">
              {points.map((p) => (
                <li key={p} className="flex gap-2.5">
                  <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-ink" aria-hidden="true" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {/* The illustration plays in when it scrolls into view. */}
        <Observe className={`flex items-center justify-center bg-soft p-6 sm:p-10 ${flip ? "md:order-1" : ""}`}>{visual}</Observe>
      </div>
    </article>
  );
}

const NEVER = [
  ["Show you a feed", "There's nothing to scroll. You only hear from your agent when something fits."],
  ["Hand out your number", "Hosts and other members never get it. If you pair up, you each get a first name and a place to meet."],
  ["Let people browse you", "There are no public profiles. What you write is only used to find the right plans for you."],
  ["Fill up your week", "A couple of passes a week at most. Saying no is always fine, and it makes the next one better."],
];

const FAQ: [string, ReactNode][] = [
  ["Is this a dating app?", "No. It's for friends, groups, clubs and things to do. Every plan is an activity with a host, not a date."],
  ["Do I need to download anything?", "No. Everything happens by text, with a link to your pass. That's the whole app, for now."],
  [
    "What does it cost?",
    "Nothing for members during early access. Some plans have their own cost, like a table fee or a day pass, and the pass always says so up front.",
  ],
  [
    "How often will you text me?",
    "Only when something fits: a couple of passes a week at most, a reminder the day before a plan you said yes to, and one question the day after.",
  ],
  ["What if I say yes and then can't go?", "Reply PASS, or tap “Can't make it anymore” on your pass. Nobody minds, and the host knows not to wait."],
  [
    "Who sees what I wrote?",
    "Your agent uses it to find plans for you, and our small team can see it to keep things running well. Other members and hosts never see your profile or your number.",
  ],
  [
    "Is it AI?",
    "Partly. Claude, an AI made by Anthropic, reads what you wrote and each plan to find the fit, and reads your replies. During early access, a person on our team checks every pass before it's sent. The point isn't more screen time. It's getting you out the door.",
  ],
  ["How do I stop?", "Reply STOP to any text and everything stops. Reply START if you ever want back in."],
];

export default function HowItWorks() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        {/* hero */}
        <section className="mx-auto w-full max-w-4xl px-5 pt-8 pb-12 text-center sm:px-8 sm:pt-14">
          <p className="eyebrow">How it works</p>
          <h1 className="display mt-4 text-[42px] leading-[1.03] font-semibold text-balance sm:text-[62px]">
            <RiseWords text="Say what you're into once." />
            <span className="text-stone">
              <RiseWords text="Your agent does the looking." from={5} />
            </span>
          </h1>
          <p className="hero-in mx-auto mt-6 max-w-2xl text-[18px] leading-relaxed text-stone" style={{ ["--d" as string]: "420ms" }}>
            No feed to scroll, no profiles to swipe, no group chats to keep up with. Here&apos;s what happens, from the
            first text to your regular Thursday thing.
          </p>
        </section>

        {/* the five steps, with a step bar that sticks while you're reading them */}
        <div>
          <StepNav
            steps={[
              ["tell", "Tell it once"],
              ["look", "It looks for you"],
              ["pass", "You get a pass"],
              ["together", "Walk in together"],
              ["again", "It gets better"],
            ]}
          />
          <section className="mx-auto mt-6 grid w-full max-w-6xl gap-6 px-5 sm:px-8">
            <Step
              id="tell"
              n="1"
              color="bg-harbour"
              title="Tell it once"
              visual={<ProfileSketch />}
              points={["About two minutes", "Change it any time by signing up again", "No photos, no bio to polish"]}
            >
              What you love, when you&apos;re usually free, the kind of plans you like, and the city you&apos;re in. Then a few
              lines in your own words. That&apos;s your whole profile, and it&apos;s only used to find things for you.
            </Step>

            <Step
              id="look"
              n="2"
              color="bg-ochre"
              title="Your agent looks for you"
              visual={<FitDiagram />}
              flip
              points={["Only plans in your city", "Only when it genuinely fits", "Shares the fit, never your details"]}
            >
              Hosts post run clubs, supper clubs, games nights and studio sessions. Your agent reads each one against what you
              said and only reaches out when there&apos;s a real overlap. We call it fit, not facts: nobody gets to browse you.
            </Step>

            <Step
              id="pass"
              n="3"
              color="bg-plum"
              title="You get a pass"
              visual={
                <div className="anim-pass-io w-full max-w-[320px]">
                  <Pass
                    compact
                    firstName="Maya"
                    reason="You wanted a group that stops for coffee, not a race."
                    title="Thursday 5k + coffee"
                    startsAt={SAMPLE_START}
                    timeZone="America/Vancouver"
                    where="Kits Beach"
                    cost="Free"
                  >
                    <div className="flex items-center gap-4">
                      <span className="btn-primary pointer-events-none flex-1">I&apos;m in</span>
                      <span className="text-[14px] text-stone">Not this one</span>
                    </div>
                  </Pass>
                </div>
              }
              points={["Tap I'm in, or reply IN", "Not this one? Tell us why if you like", "Add it to your calendar in one tap"]}
            >
              A text with one reason it fits you and a link to your pass: what, when, where, who&apos;s hosting and what it
              costs. Say yes, or let it go. Either way, there&apos;s nothing else you need to do.
            </Step>

            <Step
              id="together"
              n="4"
              color="bg-cedar"
              title="Walk in together"
              flip
              visual={
                <div className="grid w-full max-w-[340px] gap-5">
                  <PairSketch />
                  <TextThread
                    caption="Wed 4:12 pm"
                    messages={[
                      {
                        from: "agent",
                        text: "Good news: Sam is also new to Thursday 5k + coffee and wants to walk in together. Meet by the lifeguard tower at 6:20, 10 minutes before.",
                      },
                      { from: "you", text: "Great, see you there" },
                    ]}
                  />
                </div>
              }
              points={["Optional, you choose it on your pass", "First names only, never numbers", "Change your mind any time on your pass"]}
            >
              The hardest part of anything new is walking in alone. If you&apos;re new to a plan, ask to be paired with someone
              else who&apos;s new. You&apos;ll both get a first name and a place to meet, ten minutes early.
            </Step>

            <Step
              id="again"
              n="5"
              color="bg-ink"
              title="It gets better every time"
              visual={
                <TextThread
                  caption="Fri 10:02 am"
                  messages={[
                    { from: "agent", text: "How was Thursday 5k + coffee? Reply 1 if you loved it, 2 if it was ok, 3 if it wasn't for you." },
                    { from: "you", text: "1" },
                    { from: "agent", text: "Love that. I'll look for the next one like it. Reply AGAIN if you want to go back to this one too." },
                  ]}
                />
              }
              points={["One question after, never a survey", "Every “not this one” teaches it too", "Groups you love become your regular thing"]}
            >
              The day after, one short text: how was it? Your answer, and every pass you turn down, teaches your agent what to
              find next. The goal isn&apos;t more events. It&apos;s finding your people, and seeing them again.
            </Step>
          </section>
        </div>

        {/* never */}
        <section className="mx-auto w-full max-w-6xl px-5 pt-20 sm:px-8">
          <h2 className="display text-[32px] leading-tight font-semibold sm:text-[40px]">What your agent will never do</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {NEVER.map(([t, b]) => (
              <div key={t} className="card p-6">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-soft text-[16px] text-stone" aria-hidden="true">
                  ×
                </span>
                <h3 className="display mt-4 text-[20px] font-semibold">{t}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-stone">{b}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-4 rounded-[24px] border border-ink p-6 sm:flex-row sm:items-center sm:p-7">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-fog" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" strokeLinecap="round" />
              </svg>
            </span>
            <p className="text-[16px] leading-relaxed">
              <span className="font-semibold">A real person checks every pass.</span>{" "}
              <span className="text-stone">
                During early access, the AI suggests the fit and a person on our team reads every pass before it goes out.
              </span>
            </p>
          </div>
        </section>

        {/* hosts */}
        <section className="mx-auto w-full max-w-6xl px-5 pt-20 sm:px-8">
          <div className="rounded-[32px] bg-ink p-8 text-fog sm:p-12">
            <p className="text-[12px] font-semibold tracking-[0.14em] text-fog/60 uppercase">For hosts</p>
            <h2 className="display mt-3 max-w-2xl text-[32px] leading-tight font-semibold sm:text-[42px]">
              Post it once. Get the right people at the door.
            </h2>
            <div className="mt-10 grid gap-8 md:grid-cols-3">
              {[
                ["Post your plan", "What it is, when and where, who would love it, and how many new people you can welcome."],
                ["We find the fit", "Only people it genuinely fits get a pass, each with the reason why. No blasts, no spam."],
                ["They come back", "Newcomers can walk in together. The day after, we ask how it went and nudge them to come again."],
              ].map(([t, b], i) => (
                <div key={t} className="border-t border-fog/20 pt-5">
                  <span className="display text-[15px] text-fog/50">0{i + 1}</span>
                  <h3 className="display mt-2 text-[22px] font-semibold">{t}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-fog/70">{b}</p>
                </div>
              ))}
            </div>
            <div className="mt-10 flex flex-wrap items-center gap-5">
              <Link href="/host" className="inline-flex h-14 items-center rounded-full bg-fog px-8 text-[16px] font-semibold text-ink transition hover:bg-white">
                Post a plan
              </Link>
              <span className="text-[14px] text-fog/60">Free during early access. Anyone can host.</span>
            </div>
          </div>
        </section>

        {/* cities */}
        <section className="mx-auto w-full max-w-6xl px-5 pt-20 sm:px-8">
          <div className="grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
            <div>
              <p className="eyebrow">Where it works</p>
              <h2 className="display mt-3 text-[32px] leading-tight font-semibold sm:text-[40px]">Anywhere, one city at a time.</h2>
              <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-stone">
                Sign up from wherever you are. Your agent only sends passes for plans in your city, so the more people and
                hosts join where you live, the sooner it comes alive there. Bring a friend, or host the first plan yourself.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {["Vancouver", "Toronto", "Montreal", "Calgary", "Seattle", "New York", "London", "Your city"].map((c) => (
                <span
                  key={c}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[15px] ${c === "Your city" ? "border border-dashed border-stone/40 text-stone" : "border border-line bg-white"}`}
                >
                  {c === "Your city" && <span className="ping relative h-2 w-2 rounded-full bg-harbour" aria-hidden="true" />}
                  {c}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* what's next */}
        <WhereNext />

        {/* FAQ */}
        <section className="mx-auto w-full max-w-3xl px-5 pt-20 sm:px-8">
          <h2 className="display text-[32px] leading-tight font-semibold sm:text-[40px]">Questions</h2>
          <div className="mt-6 divide-y divide-line border-y border-line">
            {FAQ.map(([q, a]) => (
              <details key={q} className="faq group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[18px] font-semibold [&::-webkit-details-marker]:hidden">
                  {q}
                  <span className="text-[22px] leading-none text-stone transition group-open:rotate-45" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-[16px] leading-relaxed text-stone">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto w-full max-w-4xl px-5 py-20 text-center sm:px-8">
          <h2 className="display text-[36px] leading-tight font-semibold text-balance sm:text-[48px]">
            Your people are out there. Let your agent find them.
          </h2>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link href="/#join" className="btn-primary h-14 px-8 text-[16px]">
              Tell your agent what you&apos;re into
            </Link>
            <Link href="/host" className="btn-secondary h-14 px-8 text-[16px]">
              Host something
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
