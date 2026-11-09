"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Mark } from "./Mark";

// The hero's stack of sample passes. "I'm in" stamps the top one and lifts it
// off, "Not this one" tucks it behind the others (no swiping, on purpose), and
// when nobody is touching it, it moves on by itself.
// The passes themselves are rendered on the server and handed in as nodes.

type Leaving = "skip" | "accept" | "next";
type DeckState = { top: number; accepted: boolean; accept: () => void; skip: () => void };

const DeckContext = createContext<DeckState | null>(null);

function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

const LEAVE_MS = 480;
const STAMP_MS = 1400;
const FIRST_AUTO_MS = 6500;
const AUTO_MS = 5200;

export function PassDeck({ cards, name }: { cards: { title: string; node: ReactNode }[]; name: string }) {
  const n = cards.length;
  const [top, setTop] = useState(0);
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [first, setFirst] = useState(true);
  const [auto, setAuto] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [announce, setAnnounce] = useState("");
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const busy = leaving !== null || accepted;

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const advance = useCallback(() => {
    setTop((t) => (t + 1) % n);
    setLeaving(null);
    setAccepted(false);
  }, [n]);

  const leave = useCallback(
    (how: Leaving) => {
      setFirst(false);
      if (reduce) return advance();
      setLeaving(how);
      later(advance, LEAVE_MS);
    },
    [advance, later, reduce],
  );

  const accept = useCallback(() => {
    if (busy) return;
    setAuto(false);
    setFirst(false);
    setAccepted(true);
    setAnnounce(`Stamped: you're in for ${cards[top].title}.`);
    later(() => leave("accept"), reduce ? 2200 : STAMP_MS);
  }, [busy, cards, top, later, leave, reduce]);

  const skip = useCallback(() => {
    if (busy) return;
    setAuto(false);
    setAnnounce(`Next pass: ${cards[(top + 1) % n].title}.`);
    leave("skip");
  }, [busy, cards, top, n, leave]);

  const jump = (i: number) => {
    if (busy || i === top) return;
    setAuto(false);
    setFirst(false);
    setTop(i);
    setAnnounce(`Pass ${i + 1} of ${n}: ${cards[i].title}.`);
  };

  // Only cycle on its own while it's on screen, the tab is visible and nobody is hovering.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    const onVis = () => setOnScreen(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  useEffect(() => {
    if (!auto || hovered || !onScreen || reduce || busy) return;
    const id = window.setTimeout(() => leave("next"), first ? FIRST_AUTO_MS : AUTO_MS);
    return () => clearTimeout(id);
  }, [auto, hovered, onScreen, reduce, busy, first, top, leave]);

  return (
    <DeckContext.Provider value={{ top, accepted, accept, skip }}>
      <div ref={ref} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocusCapture={() => setAuto(false)}>
        {/* the text that brings the pass */}
        <div className="relative mb-4 h-[56px] lg:-ml-8">
          <div
            key={top}
            className="notif absolute top-0 left-0 flex w-[min(100%,372px)] items-start gap-2.5 rounded-2xl bg-white/90 px-3.5 py-2.5 shadow-[0_10px_30px_-18px_rgba(31,30,28,0.5)] ring-1 ring-line/70 backdrop-blur"
            style={{ ["--d" as string]: first ? "1.35s" : "0.3s" }}
          >
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-fog">
              <Mark size={11} />
            </span>
            <span className="min-w-0 text-[13px] leading-snug">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">overlap</span>
                <span className="text-[11px] text-stone">now</span>
              </span>
              <span className="block truncate text-stone">New pass for {name}: {cards[top].title}</span>
            </span>
          </div>
        </div>

        <div className="deck" data-first={first ? "" : undefined}>
          {cards.map((c, i) => {
            const depth = (i - top + n) % n;
            const isTop = depth === 0;
            return (
              <div
                key={i}
                className={`deck-card ${isTop ? "anim-pass" : ""}`}
                data-depth={Math.min(depth, 3)}
                data-leaving={isTop && leaving ? leaving : undefined}
                inert={!isTop}
                aria-hidden={!isTop}
              >
                {c.node}
              </div>
            );
          })}
        </div>

        <div className="mt-10 flex items-center justify-center gap-3">
          <div className="flex items-center gap-1.5" role="group" aria-label="Sample passes">
            {cards.map((c, i) => (
              <button
                key={i}
                type="button"
                onClick={() => jump(i)}
                aria-label={`Show pass ${i + 1}: ${c.title}`}
                aria-current={i === top ? "true" : undefined}
                className={`deck-dot h-2 rounded-full ${i === top ? "w-6 bg-ink" : "w-2 bg-ink/20 hover:bg-ink/40"}`}
              />
            ))}
          </div>
          <span className="text-[13px] text-stone">Sample passes. Try the buttons.</span>
        </div>
        <p className="sr-only" aria-live="polite">
          {announce}
        </p>
      </div>
    </DeckContext.Provider>
  );
}

/** The buttons at the bottom of each sample pass. */
export function DeckButtons({ index }: { index: number }) {
  const deck = useContext(DeckContext);
  if (!deck) return null;
  const done = deck.top === index && deck.accepted;
  return (
    <div className="relative flex items-center gap-4">
      <button
        type="button"
        onClick={deck.accept}
        className={`btn-primary flex-1 ${done ? "bg-cedar hover:bg-cedar" : ""}`}
        aria-pressed={done}
      >
        {done ? (
          <>
            <svg className="draw-check" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            You&apos;re in
          </>
        ) : (
          "I'm in"
        )}
      </button>
      <button type="button" onClick={deck.skip} className="text-[15px] text-stone transition hover:text-ink active:scale-[0.97]">
        Not this one
      </button>
      {done && (
        <span
          aria-hidden="true"
          className="stamp display pointer-events-none absolute bottom-[calc(100%+34px)] left-1/2 -translate-x-1/2 rotate-[-9deg] rounded-xl border-[2.5px] border-cedar bg-white/80 px-3 py-1 text-[22px] font-semibold text-cedar"
        >
          You&apos;re in
        </span>
      )}
    </div>
  );
}
