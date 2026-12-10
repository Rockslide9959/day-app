// Last-seen snapshot of the "Today" dashboard, kept in localStorage so a
// cold open can paint real content immediately instead of a spinner while
// Vercel and Neon wake up. The page always refetches in the background and
// overwrites it, so the snapshot is only ever shown for that brief window.
//
// Scoped to a single calendar date: yesterday's to-dos (before rollover)
// would be wrong for today, so a snapshot from another day is ignored.
// Cleared on logout so the next person on a shared device never sees it.

const KEY = "day:dashboard-cache:v1";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type Snapshot<T> = { date: string; data: T };

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Accessing localStorage itself can throw (blocked site data).
    return null;
  }
}

export function readDashboardCache<T>(
  date: string,
  storage: StorageLike | null = defaultStorage()
): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw) as Snapshot<T>;
    if (!snap || snap.date !== date || snap.data == null) return null;
    return snap.data;
  } catch {
    return null;
  }
}

export function writeDashboardCache<T>(
  date: string,
  data: T,
  storage: StorageLike | null = defaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(KEY, JSON.stringify({ date, data } satisfies Snapshot<T>));
  } catch {
    // Quota exceeded or storage disabled — the cache is a nice-to-have.
  }
}

export function clearDashboardCache(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(KEY);
  } catch {
    // ignore
  }
}
