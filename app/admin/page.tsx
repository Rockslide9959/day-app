"use client";

import { useEffect, useState } from "react";
import LoadingSpinner from "@/components/LoadingSpinner";
import PasswordInput from "@/components/PasswordInput";
import PageHeader from "@/components/ui/PageHeader";
import { CARD, GHOST_BUTTON, INPUT, PRIMARY_BUTTON, stagger } from "@/components/ui/styles";

type AdminUser = {
  id: string;
  username: string;
  createdAt: string;
  _count: { todos: number; scheduleItems: number; habits: number; notebookEntries: number };
};

// No 0/O/1/l/I, so a password read out over the phone can't be misheard.
const PASSWORD_CHARS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generatePassword(length = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => PASSWORD_CHARS[b % PASSWORD_CHARS.length]).join("");
}

export default function AdminPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "forbidden" | "error">("loading");
  const [query, setQuery] = useState("");
  const [resettingId, setResettingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/users")
      .then(async (res) => {
        if (res.status === 403) return setStatus("forbidden");
        if (!res.ok) return setStatus("error");
        setUsers(await res.json());
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }, []);

  const filtered = users.filter((u) => u.username.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <main className="phase-in mx-auto max-w-2xl px-4 pt-8">
      <PageHeader
        eyebrow="Admin"
        title="Accounts"
        subtitle={status === "ready" ? `${users.length} account${users.length === 1 ? "" : "s"} on Day` : undefined}
      />

      {status === "loading" && <LoadingSpinner />}
      {status === "forbidden" && (
        <p className={`${CARD} px-4 py-3 text-sm text-zinc-500 themed:text-theme-text-secondary`}>
          This page is only for admins.
        </p>
      )}
      {status === "error" && (
        <p className={`${CARD} px-4 py-3 text-sm text-red-500`}>
          Couldn&apos;t load accounts. Try refreshing.
        </p>
      )}

      {status === "ready" && (
        <>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search usernames"
            className={`${INPUT} mb-3 w-full`}
          />
          <ul className="space-y-2 pb-8">
            {filtered.map((user, i) => (
              <li key={user.id} style={stagger(i)} className={`item-in ${CARD} px-4 py-3`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50 themed:text-theme-text">
                      {user.username}
                    </p>
                    <p className="text-xs text-zinc-500 themed:text-theme-text-secondary">
                      Joined {new Date(user.createdAt).toLocaleDateString()} · {user._count.todos} to-dos ·{" "}
                      {user._count.scheduleItems} events · {user._count.habits} habits ·{" "}
                      {user._count.notebookEntries} notes
                    </p>
                  </div>
                  <button
                    onClick={() => setResettingId(resettingId === user.id ? null : user.id)}
                    className={`${GHOST_BUTTON} shrink-0 px-3.5 py-2 text-xs`}
                  >
                    {resettingId === user.id ? "Cancel" : "Reset password"}
                  </button>
                </div>
                {resettingId === user.id && <ResetPasswordForm user={user} />}
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="px-1 text-sm text-zinc-500 themed:text-theme-text-secondary">No matching accounts.</li>
            )}
          </ul>
        </>
      )}
    </main>
  );
}

function ResetPasswordForm({ user }: { user: AdminUser }) {
  const [password, setPassword] = useState(() => generatePassword());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedPassword, setSavedPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    const res = await fetch(`/api/admin/users/${user.id}/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newPassword: password }),
    });
    setSaving(false);
    if (res.ok) {
      setSavedPassword(password);
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Couldn't reset password");
    }
  }

  async function copy() {
    if (!savedPassword) return;
    await navigator.clipboard.writeText(savedPassword).catch(() => {});
    setCopied(true);
  }

  if (savedPassword) {
    return (
      <div className="check-pop mt-3 space-y-2 rounded-2xl bg-green-50 p-3 dark:bg-green-950/30 themed:bg-theme-raised">
        <p className="text-xs text-green-700 dark:text-green-300">
          ✓ {user.username}&apos;s password is now:
        </p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-xl bg-white px-3 py-2 font-mono text-sm text-zinc-900 dark:bg-zinc-900 dark:text-zinc-50 themed:bg-theme-surface themed:text-theme-text">
            {savedPassword}
          </code>
          <button onClick={copy} className={`${GHOST_BUTTON} shrink-0 px-3.5 py-2 text-xs`}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="text-xs text-zinc-500 themed:text-theme-text-secondary">
          Send it to them privately. They can change it in Settings after logging in.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="mt-3 space-y-2">
      <div className="flex gap-2">
        <PasswordInput
          value={password}
          onChange={setPassword}
          placeholder="New password (min. 8 characters)"
          autoComplete="new-password"
          className="min-w-0 flex-1"
        />
        <button type="button" onClick={() => setPassword(generatePassword())} className={`${GHOST_BUTTON} shrink-0 px-3.5 text-xs`}>
          Generate
        </button>
      </div>
      {error && <p className="nudge text-xs text-red-500">{error}</p>}
      <button type="submit" disabled={saving || !password} className={`${PRIMARY_BUTTON} w-full py-3 text-sm`}>
        {saving ? "Saving…" : `Set new password for ${user.username}`}
      </button>
    </form>
  );
}
