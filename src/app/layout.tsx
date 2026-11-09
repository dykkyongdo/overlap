import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { MOTION_BOOT } from "@/components/motion/boot";
import { MotionReady } from "@/components/motion/MotionObserver";
import "./globals.css";

// Brand fonts come from npm (@fontsource-variable), so they're bundled at build time
// and never loaded from Google at runtime.
const bricolage = localFont({
  src: "../../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
});

const instrument = localFont({
  src: "../../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-instrument",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "overlap: your people, found for you", template: "%s · overlap" },
  description:
    "Tell your agent what you're into, once. It finds the plans, groups and people that fit, and texts you a pass. No feed, no swiping.",
};

export const viewport: Viewport = {
  themeColor: "#f6f5f1",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The boot script adds data-motion to <html> before React hydrates.
    <html lang="en" data-scroll-behavior="smooth" className={`${bricolage.variable} ${instrument.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      </head>
      <body className="flex min-h-full flex-col">
        {children}
        <MotionReady />
      </body>
    </html>
  );
}
