"use client";

import { useEffect, useRef, useState } from "react";

// Plays /intro.mp4 once per app launch (per browser tab session). The
// overlay is server-rendered so the app never flashes underneath it on a
// cold open; INTRO_BOOTSTRAP_SCRIPT hides it before first paint when the
// intro has already played this session (e.g. a reload or later navigation).
export const INTRO_SEEN_KEY = "day:introSeen";

export const INTRO_BOOTSTRAP_SCRIPT = `try{if(sessionStorage.getItem("${INTRO_SEEN_KEY}"))document.documentElement.setAttribute("data-intro-seen","")}catch(e){}`;

// Matches the video's own background so letterboxing is invisible.
const BACKDROP = "#000000";
const FADE_MS = 500;
// Safety net if the video stalls or never fires "ended".
const MAX_MS = 9000;

export default function IntroSplash() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"playing" | "fading" | "gone">("playing");
  // Only ever moves forward: a late "ended"/timeout must not revive it.
  const dismiss = () => setState((s) => (s === "playing" ? "fading" : s));

  // Read the flag once per mount: StrictMode re-runs effects in dev, and the
  // second run must not see the flag the first run just wrote.
  const seenRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (seenRef.current === null) {
      seenRef.current = false;
      try {
        seenRef.current = !!sessionStorage.getItem(INTRO_SEEN_KEY);
        sessionStorage.setItem(INTRO_SEEN_KEY, "1");
      } catch {}
    }
    if (seenRef.current) {
      setState("gone");
      return;
    }

    const video = videoRef.current;
    if (video) {
      // React doesn't apply the `muted` prop to a hydrated <video>, and
      // browsers only autoplay muted media without a user gesture.
      video.muted = true;
      video.play().catch(dismiss);
    }
    const timer = setTimeout(dismiss, MAX_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (state !== "fading") return;
    const timer = setTimeout(() => setState("gone"), FADE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  if (state === "gone") return null;

  return (
    <div
      className="intro-splash fixed inset-0 z-[9999] flex items-center justify-center cursor-pointer"
      style={{
        backgroundColor: BACKDROP,
        opacity: state === "fading" ? 0 : 1,
        transition: `opacity ${FADE_MS}ms ease`,
        pointerEvents: state === "fading" ? "none" : "auto",
      }}
      onClick={dismiss}
      aria-label="Intro animation — tap to skip"
      role="button"
    >
      <video
        ref={videoRef}
        src="/intro.mp4"
        className="h-full w-full object-contain"
        muted
        playsInline
        preload="auto"
        onEnded={dismiss}
        onError={dismiss}
      />
    </div>
  );
}
