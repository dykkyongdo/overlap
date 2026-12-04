import { describe, expect, test } from "vitest";
import { feelsUnsafe, optionNumber, readReply } from "./replies.ts";

describe("readReply", () => {
  test.each([
    ["yes", "yes"],
    ["yep", "yes"],
    ["yeah", "yes"],
    ["yup", "yes"],
    ["sure", "yes"],
    ["in", "yes"],
    ["i'm in", "yes"],
    ["im in", "yes"],
    ["count me in", "yes"],
    ["sounds good", "yes"],
    ["yes please", "yes"],
    ["no", "no"],
    ["nope", "no"],
    ["nah", "no"],
    ["can't", "no"],
    ["cant", "no"],
    ["cannot", "no"],
    ["pass", "no"],
    ["no thanks", "no"],
    ["no thank you", "no"],
    ["not this one", "no"],
    ["not this time", "no"],
    ["stop", "stop"],
    ["stopall", "stop"],
    ["unsubscribe", "stop"],
    ["cancel", "stop"],
    ["end", "stop"],
    ["quit", "stop"],
    ["arret", "stop"],
    ["arrêt", "stop"],
    ["start", "start"],
    ["unstop", "start"],
    ["report", "report"],
    ["block", "block"],
  ])("%j is %s", (text, reply) => {
    expect(readReply(text)).toBe(reply);
  });

  test.each([
    ["Yes!", "yes"],
    ["yep.", "yes"],
    [" STOP ", "stop"],
    ["ARRÊT", "stop"],
    ["I’m in!", "yes"],
    ["Iʼm in", "yes"],
    ["Can‘t", "no"],
    ["  count   me\tin  ", "yes"],
    ['"Sounds good."', "yes"],
    ["no thanks!!", "no"],
    ["?unstop;:", "start"],
    ["REPORT", "report"],
    [" Block. ", "block"],
  ])("normalises %j to %s", (text, reply) => {
    expect(readReply(text)).toBe(reply);
  });

  test.each([
    ["👍", "yes"],
    ["👍🏻", "yes"],
    ["👍🏿", "yes"],
    [" 👍 ", "yes"],
    ["👎", "no"],
    ["👎🏽", "no"],
  ])("reads the emoji %s as %s", (text, reply) => {
    expect(readReply(text)).toBe(reply);
  });

  test.each([
    "ok",
    "okay",
    "yes but who else is going?",
    "no worries",
    "stop texting me please",
    "maybe",
    "",
    "   ",
    "?!.",
    "yes yes",
    "1",
    "👍👍",
  ])("leaves %j to the model", (text) => {
    expect(readReply(text)).toBeNull();
  });
});

test("a lone digit from 1 to 3 picks an option; anything else doesn't", () => {
  for (const [text, n] of [
    ["2", 2],
    [" 1 ", 1],
    ["#3", 3],
    ["2.", 2],
    ["1)", 1],
    ["2!", 2],
  ] as const) {
    expect(optionNumber(text)).toBe(n);
  }
  for (const text of ["4", "0", "12", "2 please", "option 2", "two", "2pm", ""]) {
    expect(optionNumber(text)).toBeNull();
  }
});

describe("feelsUnsafe", () => {
  test("finds it anywhere in a text, whatever the case", () => {
    for (const text of [
      "I felt unsafe at the run",
      "he kept following me after",
      "I don’t feel safe there",
      "someone GRABBED ME at the bar",
      "honestly I was scared",
      "call 911??",
    ]) {
      expect(feelsUnsafe(text), text).toBe(true);
    }
  });

  test("leaves ordinary texts alone", () => {
    for (const text of [
      "yes",
      "anyone for a run thu?",
      "it was fine, a bit fast",
      "safe travels!",
      "harassment training was dull",
    ]) {
      expect(feelsUnsafe(text), text).toBe(false);
    }
  });
});
