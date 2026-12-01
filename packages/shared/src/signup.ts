// The sign-up form, read and checked as a pure function (design 0004, section 7; design 0003,
// round 2). The agent's sign-up route runs it on whatever arrives, so a form posted straight at
// the route gets the same answers as the page. The words here are shown on the page, not texted.

/** The consent a member ticks, saved with them word for word (decision 0023). The page shows
 * this exact sentence; the route refuses any other. ponytail: a lawyer hasn't read it. */
export const CONSENT_WORDING =
  "Text me at this number. overlap will send me passes, two a week at most, and answers when I text it. Message and data rates may apply. I can reply STOP at any time.";

export const FREE_TIMES = [
  "Weekday mornings",
  "Weekday evenings",
  "Weekend days",
  "Weekend evenings",
] as const;
export const PAIR_WITH = ["anyone", "women", "men"] as const;
export const GENDERS = ["woman", "man", "nonbinary"] as const;

export interface SignUp {
  words: string;
  freeTimes: string[];
  wantsCompany: boolean;
  wantsIntro: boolean;
  pairWith: (typeof PAIR_WITH)[number];
  gender: (typeof GENDERS)[number] | null;
  firstName: string;
  /** E.164, Canada or the US: +1 and ten digits. */
  phone: string;
  consentText: string;
}

export type SignUpRead =
  | { ok: true; value: SignUp }
  /** `field` is the form control to send the member back to. */
  | { ok: false; error: string; field: string };

const no = (error: string, field: string): SignUpRead => ({ ok: false, error, field });
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Ten digits with a real area code and exchange (neither starts with 0 or 1), as +1XXXXXXXXXX. */
export function toE164(given: string): string | null {
  const digits = given.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? `+1${digits}` : null;
}

export function readSignUp(input: unknown): SignUpRead {
  const f = (input ?? {}) as Record<string, unknown>;

  const words = text(f.words);
  if (!words) return no("Tell me a little about what you're into.", "words");
  if (words.length > 500) return no("That's a lot. Keep it under 500 characters.", "words");

  // A letter first, then letters, spaces, hyphens or apostrophes: it goes into a text message.
  const firstName = text(f.firstName);
  if (!firstName) return no("What should I call you?", "name");
  if (!/^\p{L}[\p{L} '-]{0,29}$/u.test(firstName)) {
    return no("Just a first name, in letters.", "name");
  }

  const phone = toE164(text(f.phone));
  if (!phone) return no("I need a Canadian or US mobile number with its area code.", "phone");

  if (f.adult !== true) return no("overlap is for people 18 and over.", "adult");
  if (f.consent !== true) return no("I can't text you without your say-so.", "consent");
  if (f.consentText !== CONSENT_WORDING) {
    return no("This page is out of date. Reload it and try again.", "consent");
  }

  const given = Array.isArray(f.freeTimes) ? f.freeTimes : [];
  const wantsCompany = f.wantsCompany === true;
  const wantsIntro = f.wantsIntro === true;
  const pairing = wantsCompany || wantsIntro;
  const pairWith = PAIR_WITH.find((p) => p === f.pairWith);
  if (pairing && !pairWith) return no("Pick who you're happy to be paired with.", "with");

  return {
    ok: true,
    value: {
      words,
      freeTimes: FREE_TIMES.filter((t) => given.includes(t)),
      wantsCompany,
      wantsIntro,
      // Asked only when pairing is on (decision 0030); otherwise nothing is kept.
      pairWith: pairing && pairWith ? pairWith : "anyone",
      gender: pairing ? (GENDERS.find((g) => g === f.gender) ?? null) : null,
      firstName,
      phone,
      consentText: CONSENT_WORDING,
    },
  };
}
