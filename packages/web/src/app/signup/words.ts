// The consent sentence, as shown beside its box and as the agent saves it (decision 0023). It
// must match CONSENT_WORDING in packages/shared/src/signup.ts exactly: the agent refuses any
// other, so a drift shows up as "This page is out of date" the first time anyone tries it.
// packages/web imports nothing from shared, hence the copy.
export const CONSENT =
  "Text me at this number. overlap will send me passes, two a week at most, and answers when I text it. Message and data rates may apply. I can reply STOP at any time.";
