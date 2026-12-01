"use server";

// The sign-up form's one action. It holds no rules: it turns the form into the JSON the agent's
// POST /admin/signup reads, and shows what the agent answers. The agent checks every answer,
// both boxes and Turnstile again, so a form posted straight here gets no further than the page.

import { signUpCall } from "../../admin.ts";
import { CONSENT } from "./words.ts";

export interface SignUpState {
  /** What went wrong, and the form control to go back to. */
  error?: string;
  field?: string;
  /** Set once the agent has taken it: the name to greet, and the text it sent. */
  name?: string;
  text?: string;
}

export async function signUp(form: FormData): Promise<SignUpState> {
  const one = (name: string) => String(form.get(name) ?? "");
  const people = form.getAll("people");
  const res = await signUpCall({
    words: one("words"),
    freeTimes: form.getAll("free").map(String),
    wantsCompany: people.includes("company"),
    wantsIntro: people.includes("intro"),
    pairWith: one("with"),
    gender: one("me"),
    firstName: one("name"),
    phone: one("phone"),
    adult: form.get("adult") === "on",
    consent: form.get("consent") === "on",
    // The sentence this page showed beside the box; the agent saves it only if it is its own.
    consentText: CONSENT,
    human: one("cf-turnstile-response"),
  });
  const answer = (await res.json().catch(() => null)) as SignUpState | null;
  if (res.ok) return { name: one("name").trim(), text: answer?.text };
  const refusal = answer;
  return {
    error: refusal?.error ?? "Sign-up isn't working right now. Try again in a few minutes.",
    field: refusal?.field,
  };
}
