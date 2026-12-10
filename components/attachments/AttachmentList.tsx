"use client";

import { useEffect, useRef, useState } from "react";
import { unlockHeaders } from "@/lib/noteLockShared";

export type Attachment = {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImage(mimeType: string): boolean {
  return mimeType.startsWith("image/");
}

// Files on a private note need the unlock header, which plain <img>/<a>
// requests can't send (and putting the token in the URL would leave it in
// browser history) — so they're fetched and shown from memory instead.
async function fetchPrivateFile(id: string, token: string): Promise<string> {
  const res = await fetch(`/api/attachments/${id}`, { headers: unlockHeaders(token) });
  if (!res.ok) throw new Error("Couldn't open that file");
  return URL.createObjectURL(await res.blob());
}

function PrivateThumb({ attachment, token }: { attachment: Attachment; token: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    fetchPrivateFile(attachment.id, token)
      .then((u) => {
        created = u;
        if (cancelled) URL.revokeObjectURL(u);
        else setUrl(u);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [attachment.id, token]);

  if (!url) return <span className="h-10 w-10 shrink-0 rounded-lg bg-zinc-200 dark:bg-zinc-800" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="shrink-0">
      {/* eslint-disable-next-line @next/next/no-img-element -- in-memory blob; next/image can't optimize it */}
      <img src={url} alt={attachment.fileName} className="h-10 w-10 rounded-lg object-cover" />
    </a>
  );
}

// Attachment list + upload for a single to-do, event/task or notebook
// entry, keyed by linkedType/linkedId — same loose-reference convention as
// Timer. Images get an inline thumbnail; other files are download links.
export default function AttachmentList({
  linkedType,
  linkedId,
  unlockToken = null,
}: {
  linkedType: "todo" | "schedule" | "notebook";
  linkedId: string;
  // Set while a private note is open (see lib/noteLock.ts).
  unlockToken?: string | null;
}) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/attachments?linkedType=${linkedType}&linkedId=${linkedId}`, { headers: unlockHeaders(unlockToken) })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (!cancelled) setAttachments(data);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [linkedType, linkedId, unlockToken]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    setUploading(true);
    setError("");
    try {
      // Upload sequentially so a partial failure still leaves the earlier
      // files attached, and prepend each as it lands.
      for (const file of files) {
        const form = new FormData();
        form.append("file", file);
        form.append("linkedType", linkedType);
        form.append("linkedId", linkedId);
        const res = await fetch("/api/attachments", { method: "POST", headers: unlockHeaders(unlockToken), body: form });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.error || `Couldn't upload ${file.name}`);
        }
        const attachment = await res.json();
        setAttachments((prev) => [attachment, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't upload file. Try again.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    await fetch(`/api/attachments/${id}`, { method: "DELETE", headers: unlockHeaders(unlockToken) });
  }

  async function downloadPrivate(e: React.MouseEvent, a: Attachment, token: string) {
    e.preventDefault();
    setError("");
    try {
      const url = await fetchPrivateFile(a.id, token);
      const link = document.createElement("a");
      link.href = url;
      link.download = a.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError("Couldn't open that file. Try again.");
    }
  }

  return (
    <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800 themed:border-theme-border">
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400 themed:text-theme-text-muted">Attachments</p>

      {!loading && attachments.length > 0 && (
        <ul className="space-y-2">
          {attachments.map((a) => (
            <li
              key={a.id}
              className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs shadow-sm dark:bg-zinc-900 themed:bg-theme-surface"
            >
              {isImage(a.mimeType) && unlockToken && <PrivateThumb attachment={a} token={unlockToken} />}
              {isImage(a.mimeType) && !unlockToken && (
                <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- user-uploaded blob served from our API; next/image can't optimize it */}
                  <img
                    src={`/api/attachments/${a.id}`}
                    alt={a.fileName}
                    loading="lazy"
                    decoding="async"
                    className="h-10 w-10 rounded-lg object-cover"
                  />
                </a>
              )}
              <a
                href={`/api/attachments/${a.id}${isImage(a.mimeType) ? "?download=1" : ""}`}
                onClick={unlockToken ? (e) => downloadPrivate(e, a, unlockToken) : undefined}
                className="min-w-0 flex-1 truncate text-zinc-600 hover:underline dark:text-zinc-300 themed:text-theme-text-secondary"
              >
                {isImage(a.mimeType) ? "🖼️" : "📎"} {a.fileName}
                <span className="ml-1 text-zinc-400 themed:text-theme-text-muted">({formatFileSize(a.fileSize)})</span>
              </a>
              <button
                type="button"
                onClick={() => handleDelete(a.id)}
                className="shrink-0 px-1 text-zinc-300 hover:text-red-500 themed:text-theme-text-secondary themed:hover:text-red-500"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-xs text-red-500">{error}</p>}

      <input ref={fileInputRef} type="file" multiple onChange={handleFileChange} className="hidden" />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={uploading}
        className="w-full rounded-xl border border-dashed border-zinc-200 py-2 text-xs text-zinc-500 disabled:opacity-40 dark:border-zinc-800 themed:border-theme-border themed:text-theme-text-secondary"
      >
        {uploading ? "Uploading…" : "+ Attach files or images"}
      </button>
    </div>
  );
}
