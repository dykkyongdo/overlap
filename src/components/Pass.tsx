import type { ReactNode } from "react";
import { TIMEZONE } from "@/lib/config";
import { fmtTime, localHour } from "@/lib/time";

// The pass: overlap's signature object. A ticket with artwork that follows the
// time of day, one big reason in the headline, and a tear-off stub.

type Mood = { sky: string; sun: string; sunY: number; blend: "multiply" | "screen"; ink: string; label: string };

function moodFor(date: Date, tz: string): Mood {
  const h = localHour(date, tz);
  if (h >= 5 && h < 11)
    return { sky: "linear-gradient(180deg,#f3d9a4 0%,#f7ead0 55%,#f6f5f1 100%)", sun: "#C4852B", sunY: 70, blend: "multiply", ink: "#1f1e1c", label: "Morning" };
  if (h >= 11 && h < 17)
    return { sky: "linear-gradient(180deg,#bcd5e1 0%,#dbe8ee 60%,#f6f5f1 100%)", sun: "#f2c46b", sunY: 36, blend: "multiply", ink: "#1f1e1c", label: "Afternoon" };
  if (h >= 17 && h < 21)
    return { sky: "linear-gradient(180deg,#8f78a3 0%,#d9a7a0 55%,#f2d2b8 100%)", sun: "#f0b45e", sunY: 92, blend: "multiply", ink: "#1f1e1c", label: "Evening" };
  return { sky: "linear-gradient(180deg,#1f1e1c 0%,#26324a 70%,#33405a 100%)", sun: "#f6f5f1", sunY: 46, blend: "screen", ink: "#f6f5f1", label: "Night" };
}

export type PassProps = {
  firstName?: string;
  reason: string;
  title: string;
  startsAt: Date;
  /** The event's time zone. Defaults to the app's. */
  timeZone?: string | null;
  where?: string | null;
  address?: string | null;
  host?: string | null;
  cost?: string | null;
  going?: number;
  children?: ReactNode;
  compact?: boolean;
  /** Extra classes on the card, e.g. "pass-arrive anim-pass" to play the arrival (globals.css). */
  className?: string;
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[64px_1fr] gap-3 text-[15px] leading-snug">
      <span className="text-stone">{label}</span>
      <span className="text-ink">{children}</span>
    </div>
  );
}

export function Pass(p: PassProps) {
  const tz = p.timeZone || TIMEZONE;
  const mood = moodFor(p.startsAt, tz);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz, day: "numeric" }).format(p.startsAt);
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: tz, month: "short" })
    .format(p.startsAt)
    .replace(".", "");
  const weekday = new Intl.DateTimeFormat("en-CA", { timeZone: tz, weekday: "long" }).format(p.startsAt);

  return (
    <article className={`relative w-full overflow-hidden rounded-[30px] bg-white shadow-[0_1px_0_rgba(31,30,28,0.04),0_24px_60px_-28px_rgba(31,30,28,0.35)] ${p.className ?? ""}`}>
      {/* artwork */}
      <div className={`relative ${p.compact ? "h-[132px]" : "h-[168px]"} overflow-hidden`} style={{ background: mood.sky }}>
        {/* The sun (or moon) and three people. When the pass arrives, the outer two slide in to overlap. */}
        <svg className="pass-art absolute inset-0 h-full w-full" viewBox="0 0 360 168" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g className="pass-sun">
            <circle cx="282" cy={mood.sunY} r="34" fill={mood.sun} opacity={mood.label === "Night" ? 0.9 : 0.85} />
            {mood.label === "Night" && <circle cx="296" cy={mood.sunY - 8} r="30" fill="#26324a" />}
          </g>
          <g style={{ mixBlendMode: mood.blend }} opacity={mood.label === "Night" ? 0.75 : 0.92}>
            <circle className="pass-c1" cx="62" cy="150" r="48" fill="#2F6B8A" />
            <circle className="pass-c2" cx="112" cy="150" r="48" fill="#C4852B" />
            <circle className="pass-c3" cx="162" cy="150" r="48" fill="#76598A" />
          </g>
        </svg>
        <div className="absolute inset-x-5 top-4 flex items-center justify-between" style={{ color: mood.ink }}>
          <span className="display text-[17px] font-semibold">overlap</span>
          <span className="text-[11px] font-semibold tracking-[0.16em] uppercase opacity-80">{mood.label} pass</span>
        </div>
      </div>

      {/* reason + details */}
      <div className="px-6 pt-5 pb-6">
        {p.firstName && <p className="eyebrow mb-2">Found for you, {p.firstName}</p>}
        <h2 className={`display ${p.compact ? "text-[22px]" : "text-[27px]"} leading-[1.12] font-semibold text-balance`}>{p.reason}</h2>
        <div className="mt-5 grid gap-2.5">
          <Row label="What">{p.title}</Row>
          {p.where && (
            <Row label="Where">
              {p.where}
              {p.address && <span className="block text-stone">{p.address}</span>}
            </Row>
          )}
          {p.host && <Row label="Host">{p.host}</Row>}
          {p.cost && <Row label="Cost">{p.cost}</Row>}
          {typeof p.going === "number" && p.going >= 2 && <Row label="Going">{p.going} people so far</Row>}
        </div>
      </div>

      {/* perforation */}
      <div className="relative h-6" aria-hidden="true">
        <div className="absolute top-1/2 -left-3 h-6 w-6 -translate-y-1/2 rounded-full bg-fog" />
        <div className="absolute top-1/2 -right-3 h-6 w-6 -translate-y-1/2 rounded-full bg-fog" />
        <div className="absolute inset-x-6 top-1/2 border-t-2 border-dashed border-line" />
      </div>

      {/* stub */}
      <div className="flex items-end justify-between px-6 pt-3 pb-6">
        <div className="flex items-end gap-3">
          <span className="display text-[44px] leading-none font-semibold">{day}</span>
          <span className="pb-1 text-[13px] leading-tight text-stone">
            <span className="block font-semibold text-ink uppercase">{month}</span>
            {weekday}
          </span>
        </div>
        <div className="pb-1 text-right">
          <span className="display block text-[22px] leading-none font-semibold">{fmtTime(p.startsAt, tz)}</span>
          <span className="text-[11px] tracking-[0.14em] text-stone uppercase">Admit one</span>
        </div>
      </div>
      {p.children && <div className="border-t border-line px-6 py-5">{p.children}</div>}
    </article>
  );
}
