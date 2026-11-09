"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const LINKS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/events", label: "Events" },
  { href: "/admin/people", label: "People" },
  { href: "/admin/inbox", label: "Inbox" },
  { href: "/admin/setup", label: "Setup" },
];

export function NavLinks({ inboxBadge }: { inboxBadge?: ReactNode }) {
  const path = usePathname();
  return <NavList path={path} inboxBadge={inboxBadge} />;
}

/** The same links without highlighting: shown for a moment while the page loads. */
export function NavList({ path, inboxBadge }: { path: string | null; inboxBadge?: ReactNode }) {
  return (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col">
      {LINKS.map((l) => {
        const active = path ? (l.href === "/admin" ? path === "/admin" : path.startsWith(l.href)) : false;
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-[15px] font-medium whitespace-nowrap transition ${
              active ? "bg-ink text-fog" : "text-stone hover:bg-white hover:text-ink"
            }`}
          >
            {l.label}
            {l.href === "/admin/inbox" && inboxBadge}
          </Link>
        );
      })}
    </nav>
  );
}
