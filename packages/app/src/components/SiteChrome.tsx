import Link from "next/link";
import { Wordmark } from "./Mark";

export function SiteHeader({ cta = true }: { cta?: boolean }) {
  return (
    // Stays at the top while you scroll; picks up a hairline once the page moves (globals.css).
    <header className="site-header sticky top-0 z-40 w-full backdrop-blur-lg backdrop-saturate-150">
      <div className="mx-auto flex h-[68px] w-full max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" aria-label="overlap home">
          <Wordmark />
        </Link>
        <nav className="flex items-center gap-4 sm:gap-6">
          <Link href="/how-it-works" className="text-[14px] font-medium text-stone transition hover:text-ink">
            How it works
          </Link>
          {cta && (
            <Link href="/host" className="btn-secondary btn-sm">
              <span className="sm:hidden">Host</span>
              <span className="hidden sm:inline">Host something</span>
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto mt-auto w-full max-w-6xl px-5 py-10 text-[14px] text-stone sm:px-8">
      <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <span>overlap · made in Vancouver</span>
        <nav className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/how-it-works" className="hover:text-ink">How it works</Link>
          <Link href="/host" className="hover:text-ink">For hosts</Link>
          <Link href="/how-it-works#next" className="hover:text-ink">Where it&apos;s going</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          <Link href="/terms" className="hover:text-ink">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}
