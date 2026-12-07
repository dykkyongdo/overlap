"use client";

import { type FormEvent, useState, useTransition } from "react";
import { type SignUpState, signUp } from "./actions.ts";
import { CONSENT } from "./words.ts";

export const FREE = ["Weekday mornings", "Weekday evenings", "Weekend days", "Weekend evenings"];
export const WITH = { anyone: "Anyone", women: "Women only", men: "Men only" };
export const ME = { woman: "Woman", man: "Man", nonbinary: "Non-binary", "": "Rather not say" };
const PEOPLE = { company: "Someone to go with", intro: "Introductions" };

/** "Your agent's notes": what the form says so far, in the agent's words. */
function notes(form: FormData) {
  const lower = (s: string, i: number) => (i ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  const people = form.getAll("people").map((p) => PEOPLE[p as keyof typeof PEOPLE]);
  const paired = WITH[form.get("with") as keyof typeof WITH] ?? WITH.anyone;
  return {
    words: String(form.get("words") ?? "").trim(),
    free: form.getAll("free").map(String).map(lower).join(", "),
    people: people.length
      ? [...people, `paired with ${paired.toLowerCase()}`].map(lower).join(" · ")
      : "",
  };
}

declare global {
  interface Window {
    turnstile?: { reset(): void };
  }
}

export function SignUpForm({ siteKey }: { siteKey: string }) {
  const [note, setNote] = useState({ words: "", free: "", people: "" });
  const [state, setState] = useState<SignUpState>({});
  const [pending, start] = useTransition();

  // Sent by hand, not as a form action: React clears a form after its action runs, and a
  // member sent back to one field should find the rest as they left it.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      const next = await signUp(form).catch(
        (): SignUpState => ({ error: "Sign-up isn't working right now. Try again in a minute." }),
      );
      setState(next);
      if (next.name) return window.scrollTo(0, 0);
      // A Turnstile token is good once, so every refusal needs a new one.
      window.turnstile?.reset();
      if (next.field) document.getElementById(next.field)?.focus();
    });
  }

  if (state.name) return <Done name={state.name} text={state.text} />;

  const row = (label: string, value: string, empty: string) => (
    <div>
      <dt className="label">{label}</dt>
      <dd className={value ? undefined : "empty"}>{value || empty}</dd>
    </div>
  );

  return (
    <form
      className="join"
      noValidate
      onSubmit={submit}
      onInput={(e) => setNote(notes(new FormData(e.currentTarget)))}
    >
      <div className="qs">
        <div className="top">
          <p className="label">Sign up · about two minutes</p>
          <h1>Text me what you feel like doing.</h1>
          <p className="lede">
            I'll find the thing: a plan in Vancouver that fits you. Four questions first, so I know
            what fits. Say it the way you'd say it to a friend. You can change any of it later by
            text.
          </p>
        </div>

        <div className="q">
          <p className="label">1 of 4 · In your words</p>
          <h2>
            <label htmlFor="words">What are you into?</label>
          </h2>
          <textarea
            id="words"
            name="words"
            maxLength={500}
            placeholder="easy evening runs, board games, anything with a view"
            aria-describedby="words-hint"
          />
          <p className="small" id="words-hint">
            What you like, what you'd like to try, the kind of people you'd click with. The more you
            say, the better the fit.
          </p>
        </div>

        <fieldset className="q">
          <legend className="label">2 of 4 · When</legend>
          <h2>When are you usually free?</h2>
          <div className="chips">
            {FREE.map((time) => (
              <label className="chip" key={time}>
                <input type="checkbox" name="free" value={time} />
                {time}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="q">
          <legend className="label">3 of 4 · People</legend>
          <h2>I'll look for plans and groups. Want people too?</h2>
          <div className="opts">
            <label className="opt">
              <input type="checkbox" name="people" value="company" />
              <i />
              <b>Someone to go with</b>
              <span>Another member who's new to the plan, so nobody walks in alone.</span>
            </label>
            <label className="opt">
              <input type="checkbox" name="people" value="intro" />
              <i />
              <b>An introduction</b>
              <span>
                One person worth meeting. Neither of you gets a name until you've both said yes.
              </span>
            </label>
          </div>
          <div className="box" hidden={!note.people}>
            <fieldset className="sub">
              <legend className="label">Who are you happy to be paired with?</legend>
              <div className="chips">
                {Object.entries(WITH).map(([value, label]) => (
                  <label className="chip" key={value}>
                    <input
                      type="radio"
                      name="with"
                      id={value === "anyone" ? "with" : undefined}
                      value={value}
                      defaultChecked={value === "anyone"}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="sub">
              <legend className="label">And you? Optional</legend>
              <div className="chips">
                {Object.entries(ME).map(([value, label]) => (
                  <label className="chip" key={value}>
                    <input type="radio" name="me" value={value} defaultChecked={!value} />
                    {label}
                  </label>
                ))}
              </div>
              <p className="small">
                I only use this to keep limits like "women only". If you'd rather not say, I won't
                pair you with anyone who has set one. Nobody else sees your answer.
              </p>
            </fieldset>
          </div>
        </fieldset>
      </div>

      <aside className="notes" aria-label="Your agent's notes" aria-live="polite">
        <div className="stack" style={{ gap: 4 }}>
          <h3>Your agent's notes</h3>
          <p className="small">This is all I keep. It fills in as you answer.</p>
        </div>
        <dl>
          {row("Into", note.words, "A line or two helps a lot")}
          {row("Free", note.free, "Not sure yet")}
          {row("People", note.people, "Plans and groups only")}
          {row("City", "Vancouver", "")}
        </dl>
        <p className="small">Hosts and other members never see these notes.</p>
      </aside>

      <div className="last">
        <fieldset className="q">
          <legend className="label">4 of 4 · You</legend>
          <h2>What should I call you, and where do I text you?</h2>
          <div className="two">
            <label className="field">
              <span>First name</span>
              <input type="text" name="name" id="name" autoComplete="given-name" maxLength={30} />
            </label>
            <label className="field">
              <span>Mobile number</span>
              <input
                type="tel"
                name="phone"
                id="phone"
                autoComplete="tel"
                inputMode="tel"
                placeholder="604 555 0142"
              />
            </label>
          </div>
          <p className="small">Vancouver is the only city for now, and I only text in English.</p>
          <div className="ticks">
            <label className="tick">
              <input type="checkbox" name="adult" id="adult" />
              <span>I'm 18 or older.</span>
            </label>
            <label className="tick">
              <input type="checkbox" name="consent" id="consent" />
              <span>{CONSENT}</span>
            </label>
          </div>
          <div className="human">
            <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
            <div className="cf-turnstile" data-sitekey={siteKey} />
          </div>
          {state.error && (
            <p className="err" role="alert">
              {state.error}
            </p>
          )}
          <div>
            <button className="btn" type="submit" disabled={pending}>
              {pending ? "Sending..." : "Send to my agent"}
            </button>
          </div>
          <p className="small">
            By signing up you agree to the <a href="/terms">Terms</a> and the{" "}
            <a href="/privacy">Privacy page</a>.
          </p>
        </fieldset>
      </div>
    </form>
  );
}

function Done({ name, text }: { name: string; text?: string }) {
  return (
    <section className="done">
      <div className="top">
        <p className="label">One text to go</p>
        <h1>Check your phone, {name}.</h1>
        <p className="lede">
          I've just texted you. Reply YES and you're in. That's how I know the number is yours.
        </p>
      </div>
      <div className="stack">
        <div className="chat">
          <div className="bar">
            <span className="logo">overlap</span>
            <span className="small">Now</span>
          </div>
          {/* The words the agent sent, not a copy of them (rule 4). */}
          {text && <p className="bubble ov">{text}</p>}
        </div>
      </div>
      <div className="stack">
        <p className="label">What happens next</p>
        <ol className="stops">
          <li>
            <h3>Now</h3>
            <p>Reply YES. Until you do, I won't text this number again today.</p>
          </li>
          <li>
            <h3>When Vancouver opens</h3>
            <p>I'll text you that day. Nothing before then.</p>
          </li>
          <li>
            <h3>After that</h3>
            <p>
              Text me any time you feel like doing something, and I'll find it. Now and then I'll
              send a plan that fits you too: Tuesdays around 6 pm, two a week at most.
            </p>
          </li>
        </ol>
      </div>
    </section>
  );
}
