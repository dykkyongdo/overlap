import type { CSSProperties, ReactNode } from "react";
import { Mark } from "./Mark";
import { Observe } from "./motion/MotionObserver";
import "./where-next.css";

// "Where this is going" on How it works: what overlap does next, each with a
// small scene that plays in once as it scrolls into view. Clearly labelled as
// coming next, since none of it is live yet.

const v = (vars: Record<string, string | number>) => vars as CSSProperties;

/** Six people who want the same thing gather into a new group. */
function GatherScene() {
  // [start x, start y, end x, end y, colour] relative to the centre, in px
  const dots: [number, number, number, number, string][] = [
    [-120, -34, -16, -12, "bg-harbour"],
    [-84, 30, -20, 8, "bg-ochre"],
    [-40, -40, 0, -18, "bg-plum"],
    [70, -30, 18, -10, "bg-cedar"],
    [118, 26, 16, 10, "bg-harbour"],
    [40, 38, -2, 14, "bg-plum"],
  ];
  return (
    <div className="loop [isolation:isolate]" aria-hidden="true">
      <span
        className="rv-pop absolute top-[8px] left-1/2 -ml-[42px] h-[84px] w-[84px] rounded-full border-2 border-dashed border-ink/25"
        style={v({ "--d": "1150ms" })}
      />
      {dots.map(([sx, sy, ex, ey, c], i) => (
        <span
          key={i}
          className={`rv-gather absolute top-[50px] left-1/2 -mt-[11px] -ml-[11px] h-[22px] w-[22px] rounded-full ${c} mix-blend-multiply`}
          style={v({ "--sx": `${sx - ex}px`, "--sy": `${sy - ey}px`, "--d": `${120 + i * 70}ms`, translate: `${ex}px ${ey}px` })}
        />
      ))}
      <span
        className="rv absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full bg-white px-3 py-1 text-[12px] font-semibold whitespace-nowrap text-ink"
        style={v({ "--d": "1350ms" })}
      >
        New group: Sunday slow run
      </span>
    </div>
  );
}

/** Your agent and a host's agent sort the details between them. */
function AgentsScene() {
  const lines: [string, "you" | "host"][] = [
    ["Two newcomers for Thursday?", "you"],
    ["Yes, 4 spots. Meet at 6:20.", "host"],
    ["Done. I'll tell them.", "you"],
  ];
  return (
    <div className="loop px-3 py-3" aria-hidden="true">
      <div className="flex items-center justify-between text-[11px] font-semibold text-stone">
        <span className="flex items-center gap-1.5">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
            <Mark size={7} />
          </span>
          Your agent
        </span>
        <span className="flex items-center gap-1.5">
          Host&apos;s agent
          <span className="h-5 w-5 rounded-full bg-ochre" />
        </span>
      </div>
      <ol className="mt-2 grid gap-1.5">
        {lines.map(([t, who], i) => (
          <li key={t} className={`rv flex ${who === "host" ? "justify-end" : "justify-start"}`} style={v({ "--d": `${150 + i * 600}ms` })}>
            <span
              className={`rounded-[14px] px-2.5 py-1 text-[12px] leading-snug ${
                who === "host" ? "rounded-br-md bg-ink text-fog" : "rounded-bl-md bg-white text-ink"
              }`}
            >
              {t}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The same group, week after week. */
function RegularScene() {
  const weeks = ["Oct 1", "Oct 8", "Oct 15", "Oct 22"];
  return (
    <div className="loop flex flex-col items-center justify-center gap-3" aria-hidden="true">
      <div className="flex items-end gap-3">
        {weeks.map((w, i) => {
          const next = i === weeks.length - 1;
          return (
            <span key={w} className="flex flex-col items-center gap-1.5">
              <span
                className={`rv-pop relative flex h-9 w-9 items-center justify-center rounded-full ${next ? "ping bg-plum" : "bg-cedar"} text-fog`}
                style={v({ "--d": `${150 + i * 260}ms` })}
              >
                {next ? (
                  <span className="text-[10px] font-semibold">Next</span>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
              <span className="text-[11px] text-stone">{w}</span>
            </span>
          );
        })}
      </div>
      <span className="rv rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-ink" style={v({ "--d": "1300ms" })}>
        Thursday 5k, four weeks running
      </span>
    </div>
  );
}

function Next({ scene, title, children }: { scene: ReactNode; title: ReactNode; children: ReactNode }) {
  return (
    <Observe className="card p-3 pb-7">
      {scene}
      <div className="px-4 pt-6">
        <h3 className="display text-[22px] leading-tight font-semibold">{title}</h3>
        <p className="mt-2 text-[16px] leading-relaxed text-stone">{children}</p>
      </div>
    </Observe>
  );
}

export function WhereNext() {
  return (
    <section id="next" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pt-20 sm:px-8">
      <p className="eyebrow">Coming next</p>
      <h2 className="display mt-3 text-[32px] leading-tight font-semibold sm:text-[40px]">Where this is going</h2>
      <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-stone">
        Most of us have more ways to reach people than ever, and fewer people to actually do things with. overlap starts
        with one job: find the plans that fit you, and help you walk in. Here&apos;s what comes after.
      </p>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Next scene={<GatherScene />} title="When the plan doesn't exist, your agent starts it">
          Six people near Kits want a slow Sunday run and there&apos;s no club? It brings them together and finds someone
          happy to host.
        </Next>
        <Next
          scene={<AgentsScene />}
          title={
            <>
              Agents handle the <span className="whitespace-nowrap">back-and-forth</span>
            </>
          }
        >
          Your agent and the host&apos;s agent sort out the time, the spots and who&apos;s new, so nobody has to chase a
          group chat.
        </Next>
        <Next scene={<RegularScene />} title="Groups that click become a regular thing">
          When a group works, your agent helps keep it going: the next date, a reminder, a spot filled when someone moves
          away.
        </Next>
      </div>
      <p className="mt-4 rounded-[24px] border border-ink p-6 text-[16px] leading-relaxed sm:p-7">
        <span className="font-semibold">However it grows, the rules stay.</span>{" "}
        <span className="text-stone">Your agent shares fit, not facts, and nobody gets to browse you.</span>
      </p>
    </section>
  );
}
