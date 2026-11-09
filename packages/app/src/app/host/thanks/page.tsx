import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";

export default function HostThanks() {
  return (
    <>
      <SiteHeader cta={false} />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center px-5 py-20 text-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-cedar text-fog">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h1 className="display text-[40px] leading-tight font-semibold">Your plan is in.</h1>
        <p className="mt-4 text-[18px] text-stone">
          I&apos;ll take a look, then start finding people who&apos;d love it. You&apos;ll hear from me by text.
        </p>
        <Link href="/" className="btn-secondary mt-10">
          Back to overlap
        </Link>
      </main>
      <SiteFooter />
    </>
  );
}
