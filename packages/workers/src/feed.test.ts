// fetchFeed's guards, with fetch stubbed: tests never reach the network.

import { afterEach, expect, test, vi } from "vitest";
import { fetchFeed } from "./activities.ts";

afterEach(() => vi.unstubAllGlobals());

// A public address for every name, so no test asks DNS.
const feed = (url: string) => fetchFeed(url, async () => ["93.184.216.34"]);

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
  expect(await feed("https://a.test/old")).toBe("BEGIN:VCALENDAR");
  expect(fetched).toEqual(["https://a.test/old", "https://a.test/feed.ics"]);

  const refused = answers(redirect("http://169.254.169.254/latest"));
  await expect(feed("https://a.test/feed")).rejects.toThrow("not an https address");
  expect(refused).toEqual(["https://a.test/feed"]); // the second address is never asked
});

test("a redirect loop, a bad status and an oversized feed are refused", async () => {
  answers(...Array.from({ length: 5 }, () => redirect("https://a.test/again")));
  await expect(feed("https://a.test/feed")).rejects.toThrow("too many redirects");

  answers(new Response("gone", { status: 404 }));
  await expect(feed("https://a.test/feed")).rejects.toThrow("the feed answered 404");

  answers(new Response("x".repeat(2_000_001)));
  await expect(feed("https://a.test/feed")).rejects.toThrow("over 2 MB");
});

test("a name that resolves to a private address is never fetched, on a redirect too", async () => {
  for (const address of [
    "10.0.3.7",
    "127.0.0.1",
    "169.254.169.254",
    "172.20.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:10.0.0.1",
  ]) {
    const fetched = answers(new Response("BEGIN:VCALENDAR"));
    await expect(
      fetchFeed("https://looks-fine.example/feed", async () => ["93.184.216.34", address]),
      address,
    ).rejects.toThrow("isn't a public one");
    expect(fetched).toEqual([]);
  }
  // The first hop is public; the redirect's host is not.
  const fetched = answers(redirect("https://inside.example/x"), new Response("secret"));
  const resolve = async (host: string) => [
    host === "inside.example" ? "10.0.0.5" : "93.184.216.34",
  ];
  await expect(fetchFeed("https://a.example/feed", resolve)).rejects.toThrow("isn't a public one");
  expect(fetched).toEqual(["https://a.example/feed"]);
  // A name that resolves to nothing.
  await expect(fetchFeed("https://a.example/feed", async () => [])).rejects.toThrow("public");
});
