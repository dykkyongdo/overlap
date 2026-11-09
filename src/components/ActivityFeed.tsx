"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./PassDeck";

// What a host sees once their plan is out: people saying yes, newcomers
// pairing up. A sample, cycling slowly while it's on screen.

type Item = { who: string; text: string; dots: string[]; yes?: boolean };

const FEED: Item[] = [
  { who: "Maya", text: "said I'm in", dots: ["bg-harbour"], yes: true },
  { who: "Sam", text: "is new, and asked to walk in with someone", dots: ["bg-plum"] },
  { who: "Maya and Sam", text: "are meeting at the lifeguard tower, 6:20", dots: ["bg-harbour", "bg-plum"] },
  { who: "Priya", text: "said I'm in", dots: ["bg-ochre"], yes: true },
  { who: "Leo", text: "passed this time: too far", dots: ["bg-stone"] },
  { who: "Jo", text: "loved last week and said I'm in again", dots: ["bg-cedar"], yes: true },
];

const BASE_GOING = 7;
const MAX_GOING = 14;
const EVERY_MS = 2600;

export function ActivityFeed() {
  const [tick, setTick] = useState(3); // how many items have arrived so far
  const [onScreen, setOnScreen] = useState(false);
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!onScreen || reduce) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") setTick((t) => t + 1);
    }, EVERY_MS);
    return () => clearInterval(id);
  }, [onScreen, reduce]);

  let yes = 0;
  for (let k = 0; k < tick; k++) if (FEED[k % FEED.length].yes) yes++;
  const going = Math.min(BASE_GOING + yes, MAX_GOING);

  const rows = [];
  for (let k = Math.max(0, tick - 4); k < tick; k++) rows.push(k);

  return (
    <div ref={ref} className="rounded-[24px] bg-white/[0.06] p-5 ring-1 ring-white/10 sm:p-6" aria-label="Sample of what a host sees" role="img">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-semibold text-fog">Thursday 5k + coffee</p>
          <p className="text-[13px] text-fog/55">Kits Run Social, this week</p>
        </div>
        <span className="flex items-center gap-2 rounded-full bg-fog/10 px-3 py-1.5 text-[13px] font-semibold text-fog">
          <span className="ping relative h-2 w-2 rounded-full bg-[#8fc79b]" aria-hidden="true" />
          <span key={going} className="count-pop">
            {going}
          </span>{" "}
          going
        </span>
      </div>
      <ol className="relative mt-5 h-[184px]">
        {rows.map((k) => {
          const item = FEED[k % FEED.length];
          const slot = k - (tick - 3);
          return (
            <li
              key={k}
              className="feed-row absolute inset-x-0 top-0 flex h-14 items-center gap-3 rounded-2xl bg-fog/[0.07] px-3.5"
              style={{ ["--slot" as string]: Math.max(slot, 0) }}
              data-gone={slot < 0 ? "" : undefined}
            >
              <span className="flex shrink-0 -space-x-2">
                {item.dots.map((dot, i) => (
                  <span key={i} className={`h-7 w-7 rounded-full ${dot} ring-2 ring-ink`} />
                ))}
              </span>
              <span className="min-w-0 text-[14px] leading-snug text-fog/75">
                <span className="font-semibold text-fog">{item.who}</span> {item.text}
              </span>
              <span className="ml-auto shrink-0 text-[12px] text-fog/40">now</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
