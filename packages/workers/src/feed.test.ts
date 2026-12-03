// fetchFeed's guards, with fetch stubbed: tests never reach the network.

import { afterEach, expect, test, vi } from "vitest";
import { fetchFeed } from "./activities.ts";

afterEach(() => vi.unstubAllGlobals());

const answers = (...responses: Response[]) => {
  const fetched: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    return responses.shift() ?? new Response("", { status: 500 });
  });
  return fetched;
};
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

test("a redirect is followed only to https, and a relative one from where it was", async () => {
  const fetched = answers(redirect("/feed.ics"), new Response("BEGIN:VCALENDAR"));
  expect(await fetchFeed("https://a.test/old")).toBe("BEGIN:VCALENDAR");
  expect(fetched).toEqual(["https://a.test/old", "https://a.test/feed.ics"]);

  const refused = answers(redirect("http://169.254.169.254/latest"));
  await expect(fetchFeed("https://a.test/feed")).rejects.toThrow("not an https address");
  expect(refused).toEqual(["https://a.test/feed"]); // the second address is never asked
});

test("a redirect loop, a bad status and an oversized feed are refused", async () => {
  answers(...Array.from({ length: 5 }, () => redirect("https://a.test/again")));
  await expect(fetchFeed("https://a.test/feed")).rejects.toThrow("too many redirects");

  answers(new Response("gone", { status: 404 }));
  await expect(fetchFeed("https://a.test/feed")).rejects.toThrow("the feed answered 404");

  answers(new Response("x".repeat(2_000_001)));
  await expect(fetchFeed("https://a.test/feed")).rejects.toThrow("over 2 MB");
});
