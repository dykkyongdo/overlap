import type { CSSProperties, ReactNode } from "react";
import { Mark } from "./Mark";

// Small product illustrations for the marketing pages, built from the same
// pieces as the real product: text bubbles, chips, circles. Inside a
// [data-observe="once"] wrapper their pieces play in as they scroll into view
// (the rv* classes in globals.css); anywhere else they simply sit still.

const d = (ms: number) => ({ ["--d" as string]: `${ms}ms` }) as CSSProperties;

export type Bubble = { from: "agent" | "you"; text: ReactNode; time?: string };

/** A text conversation with overlap, as it would look on your phone. */
export function TextThread({ messages, caption }: { messages: Bubble[]; caption?: string }) {
  return (
    <div className="w-full max-w-[340px] rounded-[28px] bg-white p-4 shadow-[0_24px_60px_-30px_rgba(31,30,28,0.4)]">
      <div className="mb-3 flex items-center gap-2 border-b border-line px-1 pb-3">
        <Mark size={14} />
        <span className="text-[14px] font-semibold">overlap</span>
        <span className="ml-auto text-[12px] text-stone">{caption ?? "Text message"}</span>
      </div>
      <ol className="grid gap-2">
        {messages.map((m, i) => (
          <li key={i} className={`rv flex flex-col ${m.from === "you" ? "items-end" : "items-start"}`} style={d(150 + i * 650)}>
            <div
              className={`max-w-[88%] rounded-[18px] px-3.5 py-2 text-[14px] leading-snug ${
                m.from === "you" ? "rounded-br-md bg-harbour text-white" : "rounded-bl-md bg-soft text-ink"
              }`}
            >
              {m.text}
            </div>
            {m.time && <span className="mt-1 px-1 text-[11px] text-stone">{m.time}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** What someone tells their agent: a few chips and a line in their own words. */
export function ProfileSketch() {
  const chips = ["Running", "Coffee walks", "Board games"];
  return (
    <div className="w-full max-w-[340px] rounded-[28px] bg-white p-6 shadow-[0_24px_60px_-30px_rgba(31,30,28,0.4)]">
      <p className="eyebrow">What Maya told her agent</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {chips.map((c, i) => (
          <span key={c} className="rv-pop rounded-full bg-ink px-3.5 py-1.5 text-[13px] text-fog" style={d(200 + i * 130)}>
            {c}
          </span>
        ))}
        <span className="rv-pop rounded-full border border-line px-3.5 py-1.5 text-[13px] text-stone" style={d(590)}>
          Hiking
        </span>
      </div>
      <p className="rv display mt-5 rounded-2xl bg-soft px-4 py-3 text-[17px] leading-snug" style={d(750)}>
        &ldquo;Getting back into running. I want a group that grabs coffee after, not a race.&rdquo;
      </p>
      <p className="rv mt-4 text-[13px] text-stone" style={d(900)}>
        Weekday evenings · Small groups · Vancouver
      </p>
    </div>
  );
}

/** Fit, not facts: two circles, and only the overlap is shared. */
export function FitDiagram() {
  const rows = [
    ["Wants a slow, social run", "All paces, coffee after"],
    ["Free weekday evenings", "Thursdays, 6:30 pm"],
    ["Lives in Kitsilano", "Starts at Kits Beach"],
  ];
  return (
    <div className="w-full max-w-[360px]">
      <div className="relative mx-auto h-[170px] w-[300px]">
        <svg viewBox="0 0 300 170" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <circle className="rv-left" cx="105" cy="85" r="80" fill="#2F6B8A" opacity="0.9" style={{ mixBlendMode: "multiply", ...d(150) }} />
          <circle className="rv-right" cx="195" cy="85" r="80" fill="#C4852B" opacity="0.9" style={{ mixBlendMode: "multiply", ...d(150) }} />
        </svg>
        <span className="absolute top-1/2 left-[34px] -translate-y-1/2 text-[13px] leading-tight font-semibold text-white">
          What
          <br />
          you said
        </span>
        <span className="absolute top-1/2 right-[30px] -translate-y-1/2 text-right text-[13px] leading-tight font-semibold text-white">
          What the
          <br />
          host said
        </span>
        <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
          <span className="rv-pop display block text-[18px] font-semibold text-white" style={d(850)}>
            fit
          </span>
        </span>
      </div>
      <ul className="mt-5 grid gap-2">
        {rows.map(([a, b], i) => (
          <li key={a} className="rv grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl bg-white px-3 py-2 text-[13px]" style={d(1000 + i * 140)}>
            <span className="text-ink">{a}</span>
            <span className="text-cedar" aria-hidden="true">
              ✓
            </span>
            <span className="text-right text-stone">{b}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Two newcomers, introduced before they arrive. */
export function PairSketch({ a = "You", b = "Sam" }: { a?: string; b?: string }) {
  return (
    <div className="flex items-center justify-center gap-3" aria-hidden="true">
      <span className="rv-left flex h-12 w-12 items-center justify-center rounded-full bg-harbour text-[13px] font-semibold text-white" style={d(100)}>
        {a}
      </span>
      <span className="h-px w-10 border-t-2 border-dashed border-stone/40" />
      <span className="rv-pop rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-stone" style={d(650)}>
        meet 6:20
      </span>
      <span className="h-px w-10 border-t-2 border-dashed border-stone/40" />
      <span className="rv-right flex h-12 w-12 items-center justify-center rounded-full bg-plum text-[13px] font-semibold text-white" style={d(100)}>
        {b}
      </span>
    </div>
  );
}
