import type { ReactNode } from "react";

const TONES: Record<string, string> = {
  green: "bg-cedar/12 text-cedar-deep",
  blue: "bg-harbour/12 text-harbour",
  amber: "bg-ochre/15 text-[#7a5212]",
  plum: "bg-plum/12 text-plum",
  grey: "bg-soft text-stone",
  red: "bg-alert/10 text-alert",
  ink: "bg-ink text-fog",
};

export function Pill({ children, tone = "grey" }: { children: ReactNode; tone?: keyof typeof TONES | string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ${TONES[tone] ?? TONES.grey}`}>
      {children}
    </span>
  );
}

export const statusTone: Record<string, string> = {
  // events
  pending: "amber",
  live: "green",
  done: "grey",
  cancelled: "red",
  // invites
  suggested: "plum",
  sent: "blue",
  accepted: "green",
  declined: "grey",
  expired: "grey",
  // people
  active: "green",
  paused: "amber",
  stopped: "red",
};

export function Stat({ label, value, hint, accent }: { label: string; value: ReactNode; hint?: ReactNode; accent?: boolean }) {
  return (
    <div className={`rounded-[20px] border p-5 ${accent ? "border-ink bg-ink text-fog" : "border-line bg-white"}`}>
      <p className={`text-[13px] font-medium ${accent ? "text-fog/70" : "text-stone"}`}>{label}</p>
      <p className="display mt-2 text-[34px] leading-none font-semibold">{value}</p>
      {hint && <p className={`mt-2 text-[13px] ${accent ? "text-fog/60" : "text-stone"}`}>{hint}</p>}
    </div>
  );
}

export function PageTitle({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="display text-[34px] leading-tight font-semibold">{title}</h1>
        {sub && <div className="mt-1 text-[15px] text-stone">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, sub, children, actions }: { title: string; sub?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="card mb-6 p-5 sm:p-7">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="display text-[22px] font-semibold">{title}</h2>
          {sub && <div className="mt-1 text-[14px] text-stone">{sub}</div>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[14px] text-stone">{children}</p>;
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid gap-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-[20px] bg-white/70" />
      ))}
    </div>
  );
}

export const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "–");
