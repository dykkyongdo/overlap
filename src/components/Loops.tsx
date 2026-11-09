import type { CSSProperties } from "react";

// Three small looping scenes for the steps on the home page. Pure CSS
// (globals.css, "loop-*"), paused while offscreen, and with reduced motion
// each one simply shows its finished frame.

const d = (ms: number) => ({ ["--d" as string]: `${ms}ms` }) as CSSProperties;

/** 1. Tell it once: a line types itself, then it becomes interests. */
export function TellLoop() {
  return (
    <div className="loop" aria-hidden="true">
      <div className="absolute inset-x-4 top-4 rounded-xl bg-white px-3 py-2 text-[13px] text-ink shadow-[0_1px_0_rgba(31,30,28,0.05)]">
        <span className="relative inline-block whitespace-nowrap">
          <span className="loop-type inline-block">slow runs, coffee after, board games</span>
          <span className="loop-caret absolute top-0.5 left-full h-4 w-[1.5px] bg-harbour" />
        </span>
      </div>
      <div className="absolute inset-x-4 bottom-4 flex flex-wrap gap-1.5">
        <span className="loop-chip rounded-full bg-harbour px-3 py-1 text-[12px] font-semibold text-white" style={d(0)}>
          Running
        </span>
        <span className="loop-chip rounded-full bg-ochre px-3 py-1 text-[12px] font-semibold text-white" style={d(140)}>
          Coffee walks
        </span>
        <span className="loop-chip rounded-full bg-plum px-3 py-1 text-[12px] font-semibold text-white" style={d(280)}>
          Board games
        </span>
      </div>
    </div>
  );
}

/** 2. Get a pass: your agent types, the text lands, the pass slides up, you tap I'm in. */
export function PassLoop() {
  return (
    <div className="loop" aria-hidden="true">
      <div className="absolute top-4 left-4">
        <div className="loop-dots typing absolute top-0 left-0 flex h-8 items-center gap-1 rounded-[16px] rounded-bl-md bg-white px-3 motion-reduce:hidden">
          <span className="h-1.5 w-1.5 rounded-full bg-stone" />
          <span className="h-1.5 w-1.5 rounded-full bg-stone" />
          <span className="h-1.5 w-1.5 rounded-full bg-stone" />
        </div>
        <div className="loop-msg max-w-[170px] rounded-[16px] rounded-bl-md bg-white px-3 py-2 text-[12.5px] leading-snug text-ink">
          Found something for you: Thursday 5k + coffee
        </div>
      </div>
      <div className="loop-pass absolute top-8 right-4 w-[104px] overflow-hidden rounded-xl bg-white shadow-[0_12px_24px_-14px_rgba(31,30,28,0.5)]">
        <svg viewBox="0 0 104 44" className="block h-11 w-full" style={{ background: "linear-gradient(180deg,#8f78a3 0%,#d9a7a0 60%,#f2d2b8 100%)" }}>
          <circle cx="80" cy="18" r="8" fill="#f0b45e" />
          <g style={{ mixBlendMode: "multiply" }} opacity="0.92">
            <circle cx="20" cy="44" r="15" fill="#2F6B8A" />
            <circle cx="36" cy="44" r="15" fill="#C4852B" />
            <circle cx="52" cy="44" r="15" fill="#76598A" />
          </g>
        </svg>
        <div className="p-2">
          <div className="h-1.5 w-16 rounded-full bg-line" />
          <div className="mt-1 h-1.5 w-10 rounded-full bg-line" />
          <div className="loop-btn mt-2 rounded-full bg-ink py-1 text-center text-[10px] font-semibold text-white">I&apos;m in</div>
        </div>
      </div>
    </div>
  );
}

/** 3. Walk in together: two newcomers meet ten minutes early. */
export function MeetLoop() {
  return (
    <div className="loop [isolation:isolate]" aria-hidden="true">
      <span className="absolute inset-x-6 top-[73px] border-t-2 border-dashed border-stone/25" />
      <span
        className="loop-pin absolute top-4 left-1/2 rounded-full bg-white px-3 py-1 text-[12px] font-semibold whitespace-nowrap text-ink"
        style={{ transform: "translateX(-50%)" }}
      >
        Meet at 6:20
      </span>
      <span className="loop-you absolute top-[52px] left-[calc(50%-40px)] h-11 w-11 rounded-full bg-harbour mix-blend-multiply" />
      <span className="loop-sam absolute top-[52px] left-[calc(50%-4px)] h-11 w-11 rounded-full bg-plum mix-blend-multiply" />
      <span className="loop-you absolute top-[100px] left-[calc(50%-40px)] w-11 text-center text-[12px] font-semibold text-ink">You</span>
      <span className="loop-sam absolute top-[100px] left-[calc(50%-4px)] w-11 text-center text-[12px] font-semibold text-ink">Sam</span>
    </div>
  );
}
