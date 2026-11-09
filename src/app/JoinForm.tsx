"use client";

import { useActionState, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { joinAction } from "./actions";
import { AgentNotes, EMPTY_NOTES, readNotes, type Notes } from "./AgentNotes";
import { Chips, FieldError, PendingButton, useKeepValuesSubmit } from "@/components/form";
import { Mark } from "@/components/Mark";
import { Observe } from "@/components/motion/MotionObserver";
import { emptyForm } from "@/lib/forms";
import { AVAILABILITY, CITIES, CONSENT_TEXT, FORMATS, INTERESTS } from "@/lib/options";
import "./join.css";

// Signing up is a short conversation with your agent: it asks, you answer,
// and its notes on the side fill in as you go.

const d = (ms: number) => ({ ["--d" as string]: `${ms}ms` }) as CSSProperties;

// The interests most people pick come first; the rest are one tap away.
const POPULAR = [
  "Running",
  "Hiking",
  "Climbing",
  "Board games",
  "Cooking & dinners",
  "Coffee walks",
  "Live music",
  "Art & making",
  "Yoga",
  "Volleyball",
  "Book club",
  "Photography",
];
const MORE = INTERESTS.filter((i) => !POPULAR.includes(i));

/** One question from your agent: a text bubble that types itself in, then the place to answer. */
function Ask({ id, ask, htmlFor, hint, children }: { id: string; ask: ReactNode; htmlFor?: string; hint?: ReactNode; children: ReactNode }) {
  const bubble = (
    <>
      <span className="ask-dots typing absolute top-1/2 left-4 flex -translate-y-1/2 gap-1" aria-hidden="true">
        <span className="h-1.5 w-1.5 rounded-full bg-stone" />
        <span className="h-1.5 w-1.5 rounded-full bg-stone" />
        <span className="h-1.5 w-1.5 rounded-full bg-stone" />
      </span>
      <span className="ask-text display text-[19px] leading-snug font-semibold sm:text-[21px]">{ask}</span>
    </>
  );
  const bubbleClass = "rv relative inline-block max-w-full rounded-[20px] rounded-tl-md bg-soft px-4 py-2.5";
  return (
    <Observe>
      <div id={id} className="flex gap-3 sm:gap-4">
        <span className="rv-pop mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fog ring-1 ring-line" aria-hidden="true">
          <Mark size={10} />
        </span>
        <div className="min-w-0 flex-1">
          {htmlFor ? (
            <label htmlFor={htmlFor} className={`${bubbleClass} cursor-text`}>
              {bubble}
            </label>
          ) : (
            <p id={`${id}-ask`} className={bubbleClass}>
              {bubble}
            </p>
          )}
          {hint && (
            <p className="rv mt-2 text-[14px] text-stone" style={d(500)}>
              {hint}
            </p>
          )}
          <div className="rv mt-4" style={d(650)}>
            {children}
          </div>
        </div>
      </div>
    </Observe>
  );
}

export function JoinForm() {
  const [state, action, pending] = useActionState(joinAction, emptyForm);
  const onSubmit = useKeepValuesSubmit(action);
  const form = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState<Notes>(EMPTY_NOTES);
  const [more, setMore] = useState(false);

  const update = () => {
    if (form.current) setNotes(readNotes(form.current));
  };

  // The form is long, so once it's sent, bring the confirmation into view.
  useEffect(() => {
    if (!state.ok || !done.current) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    done.current.closest("section")?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }, [state.ok]);

  // If something needs fixing, take people to the first question that does.
  useEffect(() => {
    const where: Record<string, string> = { interests: "q-into", city: "q-city", first_name: "q-you", phone: "q-you", consent: "q-you" };
    const first = Object.keys(where).find((k) => state.errors[k]);
    if (!first) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(where[first])?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
  }, [state.errors]);

  if (state.ok) {
    return (
      <div ref={done} className="card px-6 py-14 text-center sm:py-20">
        <div className="pop-in mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-cedar text-fog" style={d(100)}>
          <svg className="draw-check" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h3 className="rise-in display text-[32px] leading-tight font-semibold sm:text-[40px]" style={d(250)}>
          You&apos;re in, {state.name}.
        </h3>
        <p className="rise-in mx-auto mt-3 max-w-sm text-[17px] text-stone" style={d(380)}>
          Check your texts. I&apos;ll message you when something fits. Nothing you need to do right now.
        </p>
        <p className="rise-in mx-auto mt-4 max-w-sm text-[14px] text-stone" style={d(480)}>
          overlap opens city by city. If it isn&apos;t running near you yet, you&apos;ll be among the first in when it is.
        </p>
      </div>
    );
  }

  const e = state.errors;
  return (
    // overflow-clip, not hidden: hidden would stop the notes panel from sticking while you scroll.
    <div className="card overflow-clip">
      <form ref={form} onSubmit={onSubmit} onChange={update} className="grid lg:grid-cols-[minmax(0,1fr)_400px]" noValidate>
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

        {/* the conversation */}
        <div className="grid content-start gap-12 p-6 sm:p-10 lg:col-start-1 lg:row-start-1 lg:p-12">
          <div>
            <p className="eyebrow">Two minutes, once</p>
            <h2 className="display mt-3 text-[36px] leading-tight font-semibold sm:text-[44px]">Meet your agent.</h2>
            <p className="mt-3 max-w-lg text-[17px] leading-relaxed text-stone">
              A few questions, once. Then it does the looking, and only texts you when something genuinely fits.
            </p>
          </div>

          <Ask id="q-into" ask="Hi! What are you into?" hint="Pick as many as you like.">
            <div role="group" aria-labelledby="q-into-ask">
              <Chips name="interests" options={POPULAR} />
              <div className={more ? "mt-2" : "hidden"}>
                <Chips name="interests" options={MORE} />
              </div>
              {!more && (
                <button type="button" onClick={() => setMore(true)} className="btn-quiet mt-3 text-[14px]">
                  + {MORE.length} more
                </button>
              )}
            </div>
            <label htmlFor="interests_other" className="sr-only">
              Anything else
            </label>
            <input id="interests_other" name="interests_other" className="input mt-4" placeholder="Something else? Separate with commas" />
            <FieldError message={e.interests} />
          </Ask>

          <Ask
            id="q-words"
            htmlFor="about"
            ask="Tell me in your own words. What would make a great week?"
            hint="The more you say, the better the fit. This stays between you and me."
          >
            <textarea
              id="about"
              name="about"
              rows={4}
              className="input resize-none"
              placeholder="Getting back into climbing. Would love a running group that grabs coffee after, not a race. Always up for board games."
            />
          </Ask>

          <Ask id="q-when" ask="When are you usually free?">
            <div role="group" aria-labelledby="q-when-ask">
              <Chips name="availability" options={AVAILABILITY} />
            </div>
            <p id="q-kind" className="mt-6 text-[15px] font-semibold text-ink">
              And what kind of plans do you like?
            </p>
            <div role="group" aria-labelledby="q-kind" className="mt-3">
              <Chips name="formats" options={FORMATS} defaultValue={["Small groups"]} />
            </div>
          </Ask>

          <Ask id="q-city" htmlFor="city" ask="Which city should I look in?" hint="In a suburb? Pick the nearest big city.">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <input id="city" name="city" className="input" list="city-options" placeholder="Vancouver" autoComplete="address-level2" required />
                <datalist id="city-options">
                  {CITIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <FieldError message={e.city} />
              </div>
              <div>
                <label htmlFor="neighborhood" className="sr-only">
                  Neighbourhood (optional)
                </label>
                <input id="neighborhood" name="neighborhood" className="input" placeholder="Neighbourhood (optional)" />
              </div>
            </div>
          </Ask>
        </div>

        {/* what your agent has picked up so far */}
        <aside
          className="border-y border-line bg-soft p-6 sm:p-10 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-y-0 lg:border-l lg:p-8"
          aria-label="Your agent's notes"
        >
          <div className="lg:sticky lg:top-24">
            <AgentNotes notes={notes} />
          </div>
        </aside>

        {/* the last question, then send */}
        <div className="p-6 pt-10 sm:p-10 lg:col-start-1 lg:row-start-2 lg:px-12 lg:pt-0 lg:pb-12">
          <Ask id="q-you" ask="Last thing. What should I call you, and where do I text you?">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="field-label" htmlFor="first_name">
                  First name
                </label>
                <input id="first_name" name="first_name" className="input" autoComplete="given-name" required />
                <FieldError message={e.first_name} />
              </div>
              <div>
                <label className="field-label" htmlFor="phone">
                  Mobile number
                </label>
                <input id="phone" name="phone" type="tel" className="input" autoComplete="tel" placeholder="604 555 1234" required />
                <p className="field-hint">Outside the US and Canada? Add your country code, like +44.</p>
                <FieldError message={e.phone} />
              </div>
            </div>

            <div className="mt-5 rounded-2xl bg-soft p-4">
              <label className="flex cursor-pointer items-start gap-3 text-[14px] leading-relaxed text-ink">
                <input type="checkbox" name="consent" value="yes" className="mt-1 h-5 w-5 shrink-0 accent-ink" />
                <span>
                  {CONSENT_TEXT}{" "}
                  <a href="/terms" className="underline">
                    Terms
                  </a>{" "}
                  ·{" "}
                  <a href="/privacy" className="underline">
                    Privacy
                  </a>
                </span>
              </label>
              <FieldError message={e.consent} />
            </div>

            <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
              <PendingButton pending={pending} pendingText="Sending to your agent…" className="btn-primary h-14 px-8 text-[16px]">
                Send it to my agent
              </PendingButton>
              {state.message && <p className="text-[14px] font-medium text-alert">{state.message}</p>}
            </div>
          </Ask>
        </div>
      </form>
    </div>
  );
}
