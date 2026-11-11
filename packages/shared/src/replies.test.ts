import { describe, expect, test } from "vitest";
import { readReply } from "./replies.ts";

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
