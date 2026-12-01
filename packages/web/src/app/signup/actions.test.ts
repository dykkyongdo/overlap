import { expect, test, vi } from "vitest";

const agent = {
  fetch: vi.fn(async (_: Request) => Response.json({ ok: true, text: "overlap: Hi Sam..." })),
};
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => ({ env: { ADMIN_TOKEN: "secret", AGENT: agent } }),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const { signUp } = await import("./actions.ts");
const { CONSENT } = await import("./words.ts");

function form(fields: [string, string][]) {
  const f = new FormData();
  for (const [name, value] of fields) f.append(name, value);
  return f;
}
const FILLED: [string, string][] = [
  ["words", "easy evening runs"],
  ["free", "Weekend days"],
  ["free", "Weekday evenings"],
  ["people", "company"],
  ["with", "women"],
  ["me", ""],
  ["name", " Sam "],
  ["phone", "604 555 0142"],
  ["adult", "on"],
  ["consent", "on"],
  ["cf-turnstile-response", "tok"],
];

test("the form goes to the agent's sign-up route as it was filled in, with no login", async () => {
  expect(await signUp(form(FILLED))).toEqual({ name: "Sam", text: "overlap: Hi Sam..." });
  const sent = agent.fetch.mock.calls[0]?.[0];
  expect(`${sent?.method} ${new URL(sent?.url ?? "").pathname}`).toBe("POST /admin/signup");
  expect(sent?.headers.get("authorization")).toBe("Bearer secret");
  expect(await sent?.json()).toEqual({
    words: "easy evening runs",
    freeTimes: ["Weekend days", "Weekday evenings"],
    wantsCompany: true,
    wantsIntro: false,
    pairWith: "women",
    gender: "",
    firstName: " Sam ",
    phone: "604 555 0142",
    adult: true,
    consent: true,
    consentText: CONSENT,
    human: "tok",
  });
});

test("an unticked box is sent as unticked, and the agent's refusal comes back as it is", async () => {
  agent.fetch.mockClear();
  agent.fetch.mockResolvedValueOnce(
    Response.json({ error: "overlap is for people 18 and over.", field: "adult" }, { status: 400 }),
  );
  const unticked = FILLED.filter(([name]) => name !== "adult");
  expect(await signUp(form(unticked))).toEqual({
    error: "overlap is for people 18 and over.",
    field: "adult",
  });
  expect(await agent.fetch.mock.calls[0]?.[0].json()).toMatchObject({ adult: false });
});

test("the consent sentence and the form's choices are the agent's, word for word", async () => {
  const shared = await import("../../../../shared/src/signup.ts");
  const page = await import("./form.tsx");
  expect(CONSENT).toBe(shared.CONSENT_WORDING);
  expect(page.FREE).toEqual([...shared.FREE_TIMES]);
  expect(Object.keys(page.WITH)).toEqual([...shared.PAIR_WITH]);
  expect(Object.keys(page.ME)).toEqual([...shared.GENDERS, ""]);
});
