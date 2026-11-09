"use client";

import type { CSSProperties, ReactNode } from "react";

// The right-hand side of the sign-up: what your agent has picked up so far,
// filling in as you answer, plus a preview of the kind of pass you'd get.

export type Notes = {
  firstName: string;
  interests: string[];
  about: string;
  availability: string[];
  formats: string[];
  city: string;
  neighborhood: string;
};

export const EMPTY_NOTES: Notes = {
  firstName: "",
  interests: [],
  about: "",
  availability: [],
  formats: ["Small groups"],
  city: "",
  neighborhood: "",
};

export function readNotes(form: HTMLFormElement): Notes {
  const fd = new FormData(form);
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const extra = s("interests_other")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return {
    firstName: s("first_name"),
    interests: [...fd.getAll("interests").map(String), ...extra],
    about: s("about"),
    availability: fd.getAll("availability").map(String),
    formats: fd.getAll("formats").map(String),
    city: s("city"),
    neighborhood: s("neighborhood"),
  };
}

/** How much your agent has to go on, from 0 to 1. */
export function fullness(n: Notes) {
  let p = 0;
  if (n.interests.length) p += 0.3;
  if (n.about.length > 15) p += 0.25;
  if (n.availability.length) p += 0.15;
  if (n.formats.length) p += 0.1;
  if (n.city) p += 0.2;
  return Math.min(p, 1);
}

// A sample plan for each interest, so the preview pass matches what you picked.
type Sample = { title: string; line: string; when: string; hour: number; venue: string };
const SAMPLES: Record<string, Sample> = {
  Running: { title: "Thursday 5k + coffee", line: "A slow, social run that stops for coffee.", when: "Thu 6:30 pm", hour: 18, venue: "Kits Beach" },
  Hiking: { title: "Saturday morning hike", line: "An easy trail, a small group, lunch after.", when: "Sat 9 am", hour: 9, venue: "Lynn Canyon" },
  Climbing: { title: "Sunday bouldering meetup", line: "They show new people the ropes.", when: "Sun 2 pm", hour: 14, venue: "A gym in East Van" },
  Cycling: { title: "Sunday social ride", line: "No-drop pace, with a coffee stop halfway.", when: "Sun 10 am", hour: 10, venue: "Stanley Park" },
  "Board games": { title: "Co-op board games night", line: "They teach every game, and nobody keeps score.", when: "Fri 9:30 pm", hour: 21, venue: "A café on the Drive" },
  Trivia: { title: "Pub trivia, teams of strangers", line: "You get put on a team when you walk in.", when: "Wed 8 pm", hour: 20, venue: "Main Street" },
  "Book club": { title: "Short-reads book club", line: "One short book a month. Reading it is optional.", when: "Mon 7 pm", hour: 19, venue: "A bookshop café" },
  Writing: { title: "Quiet writing hour", line: "An hour of writing, then a drink and a chat.", when: "Tue 6 pm", hour: 18, venue: "A library room" },
  "Cooking & dinners": { title: "Supper club, eight seats", line: "One long table, everyone brings a dish.", when: "Tue 7 pm", hour: 19, venue: "A home in Mount Pleasant" },
  "Coffee walks": { title: "Seawall walk and brunch", line: "An easy hour of walking, then brunch.", when: "Sun 11 am", hour: 11, venue: "English Bay" },
  "Live music": { title: "Small gig, going solo together", line: "Everyone here came on their own.", when: "Fri 8 pm", hour: 20, venue: "A small venue downtown" },
  Comedy: { title: "Comedy night, front rows saved", line: "A group of first-timers, seated together.", when: "Thu 8 pm", hour: 20, venue: "A club in Gastown" },
  Film: { title: "Indie film and a chat after", line: "Watch together, talk about it over fries.", when: "Wed 7 pm", hour: 19, venue: "A local cinema" },
  "Art & making": { title: "Wheel-throwing for beginners", line: "Nobody here has done it before.", when: "Sat 10 am", hour: 10, venue: "A studio in Mount Pleasant" },
  Photography: { title: "Photo walk, film or phone", line: "Golden hour, an easy loop, no gear talk.", when: "Thu 7 pm", hour: 19, venue: "Chinatown" },
  "Tech & startups": { title: "Builders' breakfast", line: "Eight people, what you're working on, eggs.", when: "Wed 8 am", hour: 8, venue: "A café in Yaletown" },
  "Language exchange": { title: "Spanish and English exchange", line: "Half the hour in each, all levels.", when: "Wed 6 pm", hour: 18, venue: "A café on Commercial" },
  Volunteering: { title: "Saturday beach clean-up", line: "Two hours outside, then tacos.", when: "Sat 10 am", hour: 10, venue: "Spanish Banks" },
};
function sampleFor(interest: string): Sample {
  return (
    SAMPLES[interest] ?? {
      title: `${interest}, newcomers welcome`,
      line: "A small group that's good with first-timers.",
      when: "Sat 2 pm",
      hour: 14,
      venue: "Near you",
    }
  );
}

function sky(hour: number) {
  if (hour >= 5 && hour < 11) return { bg: "linear-gradient(180deg,#f3d9a4 0%,#f7ead0 60%,#f6f5f1 100%)", sun: "#C4852B", y: 34, night: false };
  if (hour >= 11 && hour < 17) return { bg: "linear-gradient(180deg,#bcd5e1 0%,#dbe8ee 60%,#f6f5f1 100%)", sun: "#f2c46b", y: 22, night: false };
  if (hour >= 17 && hour < 21) return { bg: "linear-gradient(180deg,#8f78a3 0%,#d9a7a0 55%,#f2d2b8 100%)", sun: "#f0b45e", y: 46, night: false };
  return { bg: "linear-gradient(180deg,#1f1e1c 0%,#26324a 70%,#33405a 100%)", sun: "#f6f5f1", y: 26, night: true };
}

function MiniPass({ interest, name, place }: { interest: string; name: string; place: string }) {
  const s = sampleFor(interest);
  const k = sky(s.hour);
  return (
    <article className="pass-arrive anim-pass overflow-hidden rounded-[20px] bg-white shadow-[0_18px_40px_-26px_rgba(31,30,28,0.45)]">
      <div className="relative h-[84px] overflow-hidden" style={{ background: k.bg }}>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 320 84" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g className="pass-sun">
            <circle cx="262" cy={k.y} r="18" fill={k.sun} opacity="0.9" />
            {k.night && <circle cx="270" cy={k.y - 5} r="16" fill="#26324a" />}
          </g>
          <g style={{ mixBlendMode: k.night ? "screen" : "multiply" }} opacity={k.night ? 0.75 : 0.92}>
            <circle className="pass-c1" cx="40" cy="84" r="30" fill="#2F6B8A" />
            <circle className="pass-c2" cx="72" cy="84" r="30" fill="#C4852B" />
            <circle className="pass-c3" cx="104" cy="84" r="30" fill="#76598A" />
          </g>
        </svg>
        <span className={`display absolute top-3 left-4 text-[14px] font-semibold ${k.night ? "text-fog" : "text-ink"}`}>overlap</span>
      </div>
      <div className="px-4 pt-3 pb-4">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-stone uppercase">Found for you{name ? `, ${name}` : ""}</p>
        <p className="display mt-1 text-[18px] leading-tight font-semibold">{s.title}</p>
        <p className="mt-1 text-[14px] leading-snug text-stone">{s.line}</p>
        <div className="mt-3 flex items-center justify-between border-t-2 border-dashed border-line pt-3 text-[13px]">
          <span className="font-semibold text-ink">{s.when}</span>
          <span className="truncate pl-3 text-stone">{place || s.venue}</span>
        </div>
      </div>
    </article>
  );
}

function Row({ label, filled, children, empty }: { label: string; filled: boolean; children: ReactNode; empty: string }) {
  return (
    <div className="grid grid-cols-[92px_1fr] gap-3 py-2.5 text-[14px] leading-snug">
      <span className="text-stone">{label}</span>
      <span className="min-w-0">{filled ? children : <span className="text-stone/60">{empty}</span>}</span>
    </div>
  );
}

function Pills({ items, tone }: { items: string[]; tone: string }) {
  if (!items.length) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map((it) => (
        <span key={it} className={`pop-in rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold ${tone}`}>
          {it}
        </span>
      ))}
    </span>
  );
}

export function AgentNotes({ notes }: { notes: Notes }) {
  const p = fullness(notes);
  const gap = 38 - 24 * p; // the circles close in on each other as your agent learns more
  const status = p < 0.2 ? "Listening" : p < 0.55 ? "Getting the picture" : p < 1 ? "Almost there" : "Ready to look";
  const place = [notes.neighborhood, notes.city].filter(Boolean).join(", ");
  const words = notes.about.length > 90 ? notes.about.slice(0, 88).trimEnd() + "…" : notes.about;
  const c = (dx: number) => ({ transform: `translateX(${dx}px)` }) as CSSProperties;

  return (
    <div>
      <div className="flex items-center gap-4">
        <svg className="h-11 w-[116px] shrink-0 overflow-visible" viewBox="0 0 116 44" aria-hidden="true">
          <circle className="meter-c" cx="58" cy="22" r="18" fill="#2F6B8A" style={{ mixBlendMode: "multiply", ...c(-gap) }} />
          <circle cx="58" cy="22" r="18" fill="#C4852B" style={{ mixBlendMode: "multiply" }} />
          <circle className="meter-c" cx="58" cy="22" r="18" fill="#76598A" style={{ mixBlendMode: "multiply", ...c(gap) }} />
        </svg>
        <div>
          <p className="display text-[18px] leading-tight font-semibold">Your agent&apos;s notes</p>
          <p className="mt-0.5 flex items-center gap-2 text-[13px] text-stone" aria-live="polite">
            {p < 1 && (
              <span className="typing flex gap-0.5" aria-hidden="true">
                <span className="h-1 w-1 rounded-full bg-stone" />
                <span className="h-1 w-1 rounded-full bg-stone" />
                <span className="h-1 w-1 rounded-full bg-stone" />
              </span>
            )}
            {p === 1 && <span className="h-2 w-2 rounded-full bg-cedar" aria-hidden="true" />}
            {status}
          </p>
        </div>
      </div>

      <div className="mt-5 divide-y divide-line border-y border-line">
        <Row label="Into" filled={notes.interests.length > 0} empty="Nothing yet">
          <Pills items={notes.interests} tone="bg-ink text-fog" />
        </Row>
        <Row label="In your words" filled={!!words} empty="A line or two helps a lot">
          <span className="display text-[15px]">&ldquo;{words}&rdquo;</span>
        </Row>
        <Row label="Free" filled={notes.availability.length > 0} empty="Not sure yet">
          <Pills items={notes.availability} tone="bg-white text-ink ring-1 ring-line" />
        </Row>
        <Row label="Likes" filled={notes.formats.length > 0} empty="Anything">
          <Pills items={notes.formats} tone="bg-white text-ink ring-1 ring-line" />
        </Row>
        <Row label="Looking in" filled={!!place} empty="Which city?">
          <span className="font-semibold">{place}</span>
        </Row>
      </div>

      <div className="mt-6">
        <p className="mb-3 text-[13px] text-stone">
          {notes.interests.length ? "Your first pass could look like this" : "Pick something you love to see a sample pass"}
        </p>
        {notes.interests.length ? (
          <MiniPass key={notes.interests[0]} interest={notes.interests[0]} name={notes.firstName} place={place} />
        ) : (
          <div className="flex h-[188px] items-center justify-center rounded-[20px] border-2 border-dashed border-stone/20 text-[14px] text-stone/70">
            Your pass will show up here
          </div>
        )}
      </div>

      <p className="mt-5 text-[13px] leading-relaxed text-stone">Only your agent reads these notes. Hosts and other members never see them.</p>
    </div>
  );
}
