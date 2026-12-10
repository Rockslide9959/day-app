"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { NotebookEntryFull } from "@/components/notebook/types";
import BackButton from "@/components/BackButton";
import LoadingSpinner from "@/components/LoadingSpinner";
import { useAutosave } from "@/components/notebook/useAutosave";
import { useNotebookEditor } from "@/components/notebook/useNotebookEditor";
import RichTextEditor from "@/components/notebook/RichTextEditor";
import EditorToolbar from "@/components/notebook/EditorToolbar";
import LockIcon from "@/components/notebook/LockIcon";
import LockScreen from "@/components/notebook/LockScreen";
import AttachmentList from "@/components/attachments/AttachmentList";
import { clearDashboardCache } from "@/lib/dashboardCache";
import { unlockHeaders } from "@/lib/noteLockShared";
import { journalDateTitle } from "@/lib/notebookFormat";
import { deriveDocPlainText, plainTextToTiptapDoc, TiptapDocument } from "@/lib/richText";
import {
  clearLocalNotebookDraft as clearLocalDraft,
  LocalNotebookDraft as LocalDraft,
  readLocalNotebookDraft as readLocalDraft,
  writeLocalNotebookDraft as writeLocalDraft,
} from "@/lib/notebookDraft";

type Draft = {
  title: string;
  content: string;
  contentFormat: "plain" | "tiptap-json";
  richContent: TiptapDocument;
  tags: string;
  pinned: boolean;
};

// Whatever the editor should show for this entry's content — already-rich
// entries pass their validated richContent straight through; a legacy
// contentFormat: "plain" entry (or one with no richContent yet) gets its
// plain text converted to an equivalent document, never parsed as HTML.
function initialDocFor(entry: NotebookEntryFull): TiptapDocument {
  if (entry.contentFormat === "tiptap-json" && entry.richContent) return entry.richContent;
  return plainTextToTiptapDoc(entry.content);
}

const STATUS_LABEL: Record<string, string> = {
  idle: "",
  saving: "Saving…",
  saved: "Saved",
  offline: "Offline — will save when you're back online",
  error: "Couldn't save",
};

export default function NotebookEntryPage() {
  const params = useParams<{ id: string }>();
  // Remount per entry id (Previous/Next navigate within this same route)
  // so autosave state, drafts and form fields never leak between entries.
  return <EntryLoader key={params.id} id={params.id} />;
}

// Fetches the entry and only ever renders <EntryForm> once real data has
// loaded. Splitting this from the form matters: useAutosave seeds its
// "already saved" baseline from whatever value it sees on its very first
// render, so if the form (and its autosave hook) mounted immediately with
// empty placeholder state, loading the real entry a moment later would
// look like an unsaved edit and fire a spurious save.
//
// A private entry loads with its writing blanked out; the password screen
// trades the password for a token and the entry is fetched again with it.
// The token lives only in this component, so leaving or refreshing the page
// locks the note.
function EntryLoader({ id }: { id: string }) {
  const router = useRouter();
  const [unlock, setUnlock] = useState<{ token: string | null } | null>(null);
  const [entry, setEntry] = useState<NotebookEntryFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/notebook/${id}`, { headers: unlockHeaders(unlock?.token) })
      .then(async (res) => {
        if (res.status === 404) {
          if (!cancelled) setNotFound(true);
          return;
        }
        if (!res.ok) throw new Error("Request failed");
        const data: NotebookEntryFull = await res.json();
        if (!cancelled) setEntry(data);
      })
      .catch(() => {
        if (!cancelled) setLoadError("Couldn't load this entry. Check your connection and try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, unlock]);

  if (loading) {
    return <LoadingSpinner className="min-h-[70vh]" />;
  }

  if (notFound || !entry) {
    return (
      <main className="phase-in mx-auto max-w-2xl px-4 pt-8">
        <div className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-sm text-zinc-400 dark:border-zinc-800 themed:border-theme-border themed:text-theme-text-muted">
          {notFound ? "This entry doesn't exist, or isn't yours." : loadError}
        </div>
        <div className="mt-4 flex justify-center">
          <BackButton href="/notebook">Back to Notebook</BackButton>
        </div>
      </main>
    );
  }

  if (entry.locked && !unlock?.token) {
    return (
      <LockScreen
        mode="unlock"
        entryId={id}
        title={entry.title}
        onBack={() => router.push("/notebook")}
        onUnlocked={(token) => {
          setLoading(true);
          setEntry(null);
          setUnlock({ token });
        }}
      />
    );
  }

  return <EntryForm id={id} entry={entry} initialToken={unlock?.token ?? null} />;
}

function EntryForm({
  id,
  entry,
  initialToken,
}: {
  id: string;
  entry: NotebookEntryFull;
  initialToken: string | null;
}) {
  const router = useRouter();
  const [locked, setLocked] = useState(entry.locked);
  const [unlockToken, setUnlockToken] = useState(initialToken);
  // Same token for the autosave callback, which is captured once on mount.
  const tokenRef = useRef(initialToken);
  const [lockPanel, setLockPanel] = useState<"none" | "create" | "remove">("none");
  const [lockBusy, setLockBusy] = useState(false);
  const [lockError, setLockError] = useState("");

  const [initialDoc] = useState<TiptapDocument>(() => initialDocFor(entry));
  const baseContentFormat: "plain" | "tiptap-json" = entry.contentFormat === "tiptap-json" ? "tiptap-json" : "plain";

  const [title, setTitle] = useState(entry.title);
  const [richContent, setRichContent] = useState<TiptapDocument>(initialDoc);
  const [plainText, setPlainText] = useState(entry.content);
  const [contentFormat, setContentFormat] = useState<"plain" | "tiptap-json">(baseContentFormat);
  const [tags, setTags] = useState(entry.tags);
  const [pinned, setPinned] = useState(entry.pinned);
  const [restoreDraft, setRestoreDraft] = useState<LocalDraft | null>(() => {
    const local = readLocalDraft(id);
    if (!local || new Date(local.savedAt) <= new Date(entry.updatedAt)) return null;
    const differs = local.title !== entry.title || local.content !== entry.content || local.tags !== entry.tags;
    return differs ? local : null;
  });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const handleEditorChange = useCallback((doc: TiptapDocument) => {
    setRichContent(doc);
    setPlainText(deriveDocPlainText(doc));
    setContentFormat("tiptap-json");
  }, []);

  const editor = useNotebookEditor({
    content: initialDoc,
    onChange: handleEditorChange,
    editable: !restoreDraft,
  });

  const hasSkippedFirstDraftWriteRef = useRef(false);
  const draft: Draft = { title, content: plainText, contentFormat, richContent, tags, pinned };

  // Persist a local recovery copy on every change (skipping the render
  // right after mount, so opening an unedited entry doesn't immediately
  // write a redundant draft).
  useEffect(() => {
    if (!hasSkippedFirstDraftWriteRef.current) {
      hasSkippedFirstDraftWriteRef.current = true;
      return;
    }
    // Never leave a readable copy of a private note on the device.
    if (locked) return;
    writeLocalDraft(id, draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, title, plainText, contentFormat, richContent, tags, pinned]);

  const save = useCallback(
    async (value: Draft) => {
      const payload: Record<string, unknown> =
        value.contentFormat === "tiptap-json"
          ? { title: value.title, richContent: value.richContent, tags: value.tags, pinned: value.pinned }
          : { title: value.title, content: value.content, tags: value.tags, pinned: value.pinned };
      const res = await fetch(`/api/notebook/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...unlockHeaders(tokenRef.current) },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Save failed");
    },
    [id]
  );

  const { status, flush, retry, hasUnsavedChanges } = useAutosave<Draft>({
    initialValue: { title: entry.title, content: entry.content, contentFormat: baseContentFormat, richContent: initialDoc, tags: entry.tags, pinned: entry.pinned },
    value: draft,
    save,
    enabled: !restoreDraft,
    onSaved: () => clearLocalDraft(id),
  });

  // Save first, so nothing typed before locking is still waiting to be sent.
  async function startLocking() {
    setLockError("");
    setLockBusy(true);
    await flush();
    setLockBusy(false);
    if (hasUnsavedChanges()) {
      setLockError("Couldn't save your latest changes, so the note wasn't locked. Try again.");
      return;
    }
    setLockPanel("create");
  }

  function finishLocking(token: string) {
    tokenRef.current = token;
    setUnlockToken(token);
    setLocked(true);
    setLockPanel("none");
    // Both can hold a readable copy of this note from before it was locked.
    clearLocalDraft(id);
    clearDashboardCache();
  }

  async function removeLock() {
    setLockError("");
    setLockBusy(true);
    try {
      const res = await fetch(`/api/notebook/${id}/lock`, { method: "DELETE", headers: unlockHeaders(tokenRef.current) });
      if (!res.ok) throw new Error("Request failed");
      tokenRef.current = null;
      setUnlockToken(null);
      setLocked(false);
      setLockPanel("none");
    } catch {
      setLockError("Couldn't make this note public. Try again.");
    }
    setLockBusy(false);
  }

  // Private notes keep no recovery draft, so leaving with a failed save
  // would really lose the writing.
  async function saveBeforeLeaving(): Promise<boolean> {
    await flush();
    if (!locked || !hasUnsavedChanges()) return true;
    return window.confirm("Your latest changes to this private note haven't been saved. Leave and lose them?");
  }

  function applyRestoredDraft() {
    if (!restoreDraft) return;
    setTitle(restoreDraft.title);
    setTags(restoreDraft.tags);
    const restoredDoc =
      restoreDraft.contentFormat === "tiptap-json" && restoreDraft.richContent
        ? restoreDraft.richContent
        : plainTextToTiptapDoc(restoreDraft.content);
    // setContent's default emitUpdate:true fires the editor's onUpdate,
    // which syncs richContent/plainText/contentFormat state for us.
    editor?.commands.setContent(restoredDoc);
    setRestoreDraft(null);
  }

  function discardRestoredDraft() {
    clearLocalDraft(id);
    setRestoreDraft(null);
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/notebook/${id}`, { method: "DELETE", headers: unlockHeaders(tokenRef.current) });
      if (!res.ok) throw new Error("Delete failed");
      clearLocalDraft(id);
      router.push("/notebook");
    } catch {
      setDeleteError("Couldn't delete this entry. Try again.");
      setDeleting(false);
    }
  }

  async function goToNeighbor(neighborId: string | null) {
    if (!neighborId) return;
    if (await saveBeforeLeaving()) router.push(`/notebook/${neighborId}`);
  }

  async function backToNotebook() {
    if (await saveBeforeLeaving()) router.push("/notebook");
  }

  const isJournal = entry.entryType === "journal";

  return (
    <>
    {lockPanel === "create" && (
      <LockScreen mode="create" entryId={id} title={title} onBack={() => setLockPanel("none")} onLocked={finishLocking} />
    )}
    {/* Extra top clearance below sm: TopBar's fixed Settings button sits at
        the same top-right corner as the Pin button below on narrow screens
        (see components/TopBar.tsx) — pt-6 alone let them overlap. */}
    <main className="phase-in mx-auto flex max-w-2xl flex-col px-4 pb-24 pt-[calc(env(safe-area-inset-top)+4rem)] sm:pt-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <BackButton onClick={backToNotebook}>Back to Notebook</BackButton>
        <div className="flex shrink-0 items-center gap-2">
        <button
          onClick={() => (locked ? setLockPanel("remove") : startLocking())}
          disabled={lockBusy || Boolean(restoreDraft)}
          aria-label={locked ? "Private. Make this note public" : "Public. Make this note private"}
          className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium disabled:opacity-60 ${
            locked
              ? "border-zinc-500 bg-zinc-500 text-white dark:border-zinc-600 dark:bg-zinc-600"
              : "border-zinc-200 text-zinc-500 dark:border-zinc-700 themed:border-theme-border themed:text-theme-text-secondary"
          }`}
        >
          <LockIcon open={!locked} className="h-3.5 w-3.5" />
          {locked ? "Private" : "Public"}
        </button>
        <button
          onClick={() => setPinned((p) => !p)}
          aria-pressed={pinned}
          aria-label={pinned ? "Unpin this entry" : "Pin this entry"}
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
            pinned
              ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
              : "border border-zinc-200 text-zinc-500 dark:border-zinc-700 themed:border-theme-border themed:text-theme-text-secondary"
          }`}
        >
          📌 {pinned ? "Pinned" : "Pin"}
        </button>
        </div>
      </div>

      {lockPanel === "remove" && (
        <div className="mb-3 rounded-xl bg-zinc-100 px-4 py-3 text-sm text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 themed:bg-theme-raised themed:text-theme-text">
          <p className="mb-2">Make this note public? It will open without a password.</p>
          <div className="flex gap-2">
            <button
              onClick={removeLock}
              disabled={lockBusy}
              className="rounded-lg bg-zinc-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
            >
              Make public
            </button>
            <button onClick={() => setLockPanel("none")} className="rounded-lg px-3 py-1.5 text-xs font-medium">
              Keep private
            </button>
          </div>
        </div>
      )}
      {lockError && (
        <p role="alert" className="mb-3 text-xs text-red-500">
          {lockError}
        </p>
      )}

      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500 themed:text-theme-text-secondary">
        <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-medium dark:bg-zinc-800 themed:bg-theme-raised">
          {isJournal ? `📓 ${journalDateTitle(entry.journalDate!)}` : "📝 Note"}
        </span>
        <span>Created {new Date(entry.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
      </div>

      {restoreDraft && (
        <div className="mb-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          <p className="mb-2">
            You have unsaved writing from a previous session that&apos;s newer than what&apos;s saved. Restore it?
          </p>
          <div className="flex gap-2">
            <button
              onClick={applyRestoredDraft}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white"
            >
              Restore draft
            </button>
            <button
              onClick={discardRestoredDraft}
              className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-700 dark:border-amber-800 dark:text-amber-300 themed:border-theme-border"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      <label className="sr-only" htmlFor="entry-title">
        Title
      </label>
      <input
        id="entry-title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title"
        className="mb-2 w-full rounded-xl border border-transparent bg-transparent px-1 text-xl font-semibold text-zinc-900 outline-none focus:border-zinc-200 focus:bg-white focus:px-3 focus:py-2 dark:text-zinc-50 dark:focus:border-zinc-700 dark:focus:bg-zinc-900 themed:text-theme-text themed:focus:border-theme-border themed:focus:bg-theme-surface"
      />

      <EditorToolbar editor={editor} />
      <RichTextEditor editor={editor} entryId={id} />

      <label className="mt-3 block text-xs text-zinc-500 themed:text-theme-text-secondary" htmlFor="entry-tags">
        Tags (comma-separated)
        <input
          id="entry-tags"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="e.g. work, ideas"
          className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900 themed:border-theme-border themed:bg-theme-surface"
        />
      </label>

      <div className="mt-2 flex items-center justify-between text-xs text-zinc-400 themed:text-theme-text-muted">
        <span aria-live="polite">{STATUS_LABEL[status]}</span>
        {status === "error" && (
          <button onClick={() => retry()} className="font-medium text-red-500">
            Retry
          </button>
        )}
      </div>

      <div className="mt-4">
        <AttachmentList linkedType="notebook" linkedId={id} unlockToken={unlockToken} />
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <button
          onClick={() => goToNeighbor(entry.neighbors?.prevId ?? null)}
          disabled={!entry.neighbors?.prevId}
          className="flex-1 rounded-xl border border-zinc-200 py-2.5 text-sm font-medium text-zinc-600 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 themed:border-theme-border themed:text-theme-text-secondary"
        >
          ← Previous entry
        </button>
        <button
          onClick={() => goToNeighbor(entry.neighbors?.nextId ?? null)}
          disabled={!entry.neighbors?.nextId}
          className="flex-1 rounded-xl border border-zinc-200 py-2.5 text-sm font-medium text-zinc-600 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 themed:border-theme-border themed:text-theme-text-secondary"
        >
          Next entry →
        </button>
      </div>

      <div className="mt-4 border-t border-zinc-100 pt-3 dark:border-zinc-800 themed:border-theme-border">
        {deleteError && <p className="mb-2 text-xs text-red-500">{deleteError}</p>}
        {confirmingDelete ? (
          <div className="flex gap-2">
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {deleting ? "Deleting…" : "Confirm delete"}
            </button>
            <button
              onClick={() => setConfirmingDelete(false)}
              className="rounded-xl border border-zinc-200 px-4 py-2 text-sm text-zinc-500 dark:border-zinc-700 themed:border-theme-border themed:text-theme-text-secondary"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmingDelete(true)}
            className="rounded-xl border border-zinc-200 px-4 py-2 text-sm text-red-500 dark:border-zinc-700 themed:border-theme-border"
          >
            Delete entry
          </button>
        )}
      </div>
    </main>
    </>
  );
}
