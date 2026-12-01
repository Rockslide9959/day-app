import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import BottomNav from "@/components/BottomNav";
import TopBar from "@/components/TopBar";
import RegisterSW from "@/components/RegisterSW";
import IntroSplash, { INTRO_BOOTSTRAP_SCRIPT } from "@/components/IntroSplash";
import SwipeNav from "@/components/SwipeNav";
import { ThemeProvider } from "@/components/ThemeProvider";
import { IconStyleProvider } from "@/components/IconStyleProvider";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Day",
  description: "Schedule, to-dos, habits and journal for everyday life",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Day",
  },
  icons: {
    icon: "/icons/icon-192-v3.png",
    apple: "/icons/icon-192-v3.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#18181b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // The bootstrap script below mutates <html>'s class/style/data-theme
      // synchronously before hydration (see lib/theme.ts), so the server-
      // rendered markup and the live DOM legitimately differ there by the
      // time React hydrates — suppressed only for this element, not body.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-50 dark:bg-black crimson:bg-crimson-obsidian">
        {/* Runs before React hydrates / first paint, so a returning user's
            saved theme never flashes to the default before this app-level
            provider mounts. Static, hardcoded script body — no interpolated
            request or user data. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        {/* Same idea for the launch intro: hides it pre-paint if it already
            played this session. Static script body, no interpolated data. */}
        <script dangerouslySetInnerHTML={{ __html: INTRO_BOOTSTRAP_SCRIPT }} />
        <IntroSplash />
        <ThemeProvider>
          <IconStyleProvider>
            <RegisterSW />
            <TopBar />
            <SwipeNav>{children}</SwipeNav>
            <BottomNav />
          </IconStyleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
