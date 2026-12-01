import { expect, test } from "vitest";
import { confirmNumber, smsSafe, welcome } from "./copy.ts";
import { CONSENT_WORDING, readSignUp, toE164 } from "./signup.ts";

const form = {
  words: "  easy evening runs, board games  ",
  freeTimes: ["Weekend days", "Whenever", "Weekday evenings"],
  wantsCompany: true,
  wantsIntro: false,
  pairWith: "women",
  gender: "woman",
  firstName: " Sam ",
  phone: "(604) 555-0142",
  adult: true,
  consent: true,
  consentText: CONSENT_WORDING,
};
const refused = (change: object) => {
  const read = readSignUp({ ...form, ...change });
  return read.ok ? "accepted" : read.field;
};

test("a full form is read, trimmed, and only known answers are kept", () => {
  expect(readSignUp(form)).toEqual({
    ok: true,
    value: {
      words: "easy evening runs, board games",
      freeTimes: ["Weekday evenings", "Weekend days"],
      wantsCompany: true,
      wantsIntro: false,
      pairWith: "women",
      gender: "woman",
      firstName: "Sam",
      phone: "+16045550142",
      consentText: CONSENT_WORDING,
    },
  });
});

test("neither box is assumed: without 18+ or the consent, nothing is read", () => {
  expect(refused({ adult: false })).toBe("adult");
  expect(refused({ adult: "true" })).toBe("adult");
  expect(refused({ consent: undefined })).toBe("consent");
  // The wording saved is the wording shown: a page with other words is refused.
  expect(refused({ consentText: "Text me." })).toBe("consent");
});

test("each missing or odd answer sends the member back to its field", () => {
  expect(refused({ words: "  " })).toBe("words");
  expect(refused({ words: "x".repeat(501) })).toBe("words");
  expect(refused({ firstName: "" })).toBe("name");
  expect(refused({ firstName: "Sam http://x.co" })).toBe("name");
  expect(refused({ firstName: "S".repeat(31) })).toBe("name");
  expect(refused({ phone: "555 0142" })).toBe("phone");
  expect(refused({ pairWith: "nobody" })).toBe("with");
  expect(readSignUp(null).ok).toBe(false);
});

test("pairing answers are kept only when pairing is on", () => {
  const read = readSignUp({ ...form, wantsCompany: false, pairWith: "nobody" });
  expect(read.ok && [read.value.pairWith, read.value.gender]).toEqual(["anyone", null]);
  const quiet = readSignUp({ ...form, gender: "rather not say" });
  expect(quiet.ok && quiet.value.gender).toBeNull();
});

test("phone numbers: Canada and the US, written any way", () => {
  expect(toE164("604 555 0142")).toBe("+16045550142");
  expect(toE164("+1 (604) 555-0142")).toBe("+16045550142");
  expect(toE164("16045550142")).toBe("+16045550142");
  for (const bad of ["", "5550142", "+44 20 7946 0958", "104 555 0142", "604 155 0142"]) {
    expect(toE164(bad)).toBeNull();
  }
});

test("the confirmation text is one plain segment, even for a long name", () => {
  const body = confirmNumber("Bartholomew-Alexander Montgomery");
  expect(body).toBe(smsSafe(body));
  expect(body.length).toBeLessThanOrEqual(160);
  expect(confirmNumber("Sam")).toBe(
    "overlap: Hi Sam, this is your agent. Reply YES to confirm this is your number. Reply STOP to stop.",
  );
});

test("the welcome is one plain segment for a usual name, and has no stop line", () => {
  const body = welcome("Sam");
  expect(body).toBe(smsSafe(body));
  expect(body.length).toBeLessThanOrEqual(160);
  expect(body).not.toMatch(/stop/i);
});
