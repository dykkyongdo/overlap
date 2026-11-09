import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "./SiteChrome";

export function ProsePage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:px-8">
        <h1 className="display text-[40px] leading-tight font-semibold">{title}</h1>
        <p className="mt-2 text-[14px] text-stone">Last updated {updated}</p>
        <div className="mt-8 grid gap-5 text-[16px] leading-relaxed text-ink [&_h2]:font-display [&_h2]:tracking-tight [&_h2]:mt-4 [&_h2]:text-[22px] [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:text-stone [&_ul]:grid [&_ul]:gap-1.5 [&_ul]:text-stone">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
