"use client";

import { useState } from "react";
import { MIN_NOTE_PASSWORD } from "@/lib/noteLockShared";
import LockIcon from "@/components/notebook/LockIcon";

const FIELD =
  "h-14 w-full rounded-xl border-2 border-white bg-transparent px-4 text-base text-white outline-none placeholder:text-white/90 focus:ring-4 focus:ring-white/30";
const TEXT_BUTTON = "rounded-lg px-2 py-1 text-sm font-medium text-white underline-offset-4 hover:underline";

async function errorFrom(res: Response): Promise<string> {
  const data = await res.json().catch(() => null);
  return data?.error || "Something went wrong. Try again.";
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

type Props = {
  entryId: string;
  title: string;
  onBack: () => void;
} & (
  | // Choosing a password for a note that's becoming private.
  { mode: "create"; onLocked: (token: string) => void }
  // Opening a private note. The token is null if the lock was removed.
  | { mode: "unlock"; onUnlocked: (token: string | null) => void }
);

// Full-screen grey password page for private notes.
export default function LockScreen(props: Props) {
  const { entryId, title, onBack, mode } = props;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const heading = mode === "create" ? "Make this note private" : forgot ? "Forgot the password?" : title;
  const hint =
    mode === "create"
      ? "Choose a password just for this note."
      : forgot
        ? "Enter your Day account password to remove this note's lock. The note becomes public again."
        : "This note is private.";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (mode === "create") {
      if (password.length < MIN_NOTE_PASSWORD) return setError(`Use at least ${MIN_NOTE_PASSWORD} characters`);
      if (password !== confirm) return setError("Those passwords don't match");
    } else if (!password) {
      return setError("Enter the password");
    }

    setBusy(true);
    try {
      const url = `/api/notebook/${entryId}`;
      const res =
        mode === "create"
          ? await fetch(`${url}/lock`, json("POST", { password }))
          : forgot
            ? await fetch(`${url}/lock`, json("DELETE", { accountPassword: password }))
            : await fetch(`${url}/unlock`, json("POST", { password }));
      if (!res.ok) {
        setError(await errorFrom(res));
        setBusy(false);
        return;
      }
      const data = await res.json();
      if (props.mode === "create") props.onLocked(data.unlockToken);
      else props.onUnlocked(data.unlockToken ?? null);
    } catch {
      setError("Couldn't connect. Check your connection and try again.");
      setBusy(false);
    }
  }

  function toggleForgot() {
    setForgot((f) => !f);
    setPassword("");
    setError("");
  }

  const eye = (
    <button
      type="button"
      onClick={() => setVisible((v) => !v)}
      aria-label={visible ? "Hide password" : "Show password"}
      className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-white outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-6 w-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        {!visible && <path d="m3 3 18 18" />}
      </svg>
    </button>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-heading"
      className="fixed inset-0 z-50 overflow-y-auto bg-zinc-500 text-white dark:bg-zinc-700"
    >
      <div className="mx-auto flex min-h-full w-full max-w-sm flex-col px-5 pb-10 pt-[calc(env(safe-area-inset-top)+1.5rem)]">
        <button type="button" onClick={onBack} className={`${TEXT_BUTTON} -ml-2 self-start`}>
          ← {mode === "create" ? "Cancel" : "Back to Notebook"}
        </button>

        <form onSubmit={submit} className="my-auto space-y-6 py-8">
          <div className="text-center">
            <LockIcon className="mx-auto mb-3 h-12 w-12" />
            <h1 id="lock-heading" className="break-words text-xl font-semibold">
              {heading}
            </h1>
            <p className="mt-1 text-sm">{hint}</p>
          </div>

          <div className="relative">
            <input
              key={String(forgot)}
              autoFocus
              type={visible ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-label={forgot ? "Account password" : "Password"}
              placeholder={forgot ? "Account password" : "Password"}
              // A note's password isn't the site login — keep password
              // managers from saving it over the account's.
              autoComplete={forgot ? "current-password" : "one-time-code"}
              className={`${FIELD} ${mode === "unlock" ? "pr-14" : ""}`}
            />
            {mode === "unlock" && eye}
          </div>

          {mode === "create" && (
            <div className="relative">
              <input
                type={visible ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                aria-label="Confirm password"
                placeholder="Confirm password"
                autoComplete="one-time-code"
                className={`${FIELD} pr-14`}
              />
              {eye}
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-xl bg-black/40 px-4 py-2.5 text-center text-sm font-medium">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="h-14 w-full rounded-xl bg-white text-lg font-bold text-black outline-none transition active:scale-[0.98] focus-visible:ring-4 focus-visible:ring-white/40 disabled:opacity-60"
          >
            {busy ? "One moment…" : "Confirm"}
          </button>

          {mode === "unlock" ? (
            <div className="text-center">
              <button type="button" onClick={toggleForgot} className={TEXT_BUTTON}>
                {forgot ? "Use the note's password" : "Forgot password?"}
              </button>
            </div>
          ) : (
            <p className="text-center text-xs">If you forget it, your account password can remove the lock.</p>
          )}
        </form>
      </div>
    </div>
  );
}
