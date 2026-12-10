// Server-only: password locks on notebook entries ("Private" notes).
//
// A locked entry's writing never leaves the server without an unlock token.
// The token is handed out by /api/notebook/[id]/unlock after a correct
// password, held only in the open page's memory, and sent back in the
// NOTE_UNLOCK_HEADER header — so leaving or refreshing the note locks it.
import { createHmac, timingSafeEqual } from "crypto";
import type { NotebookEntry } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/passwords";
import { NOTE_UNLOCK_HEADER } from "@/lib/noteLockShared";

// Long enough that a normal writing session never outlives its token.
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_UNLOCK_ATTEMPTS = 5;
const COOLDOWN_MS = 5 * 60 * 1000;

type LockedRow = { id: string; userId: string; lockHash: string | null };

// Signing over lockHash means changing or removing the password instantly
// invalidates every token issued for the old one.
function sign(row: LockedRow, expires: string): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not configured");
  return createHmac("sha256", secret)
    .update(`note-unlock:${row.userId}:${row.id}:${row.lockHash}:${expires}`)
    .digest();
}

export function createUnlockToken(row: LockedRow, now = Date.now()): string {
  const expires = String(now + TOKEN_TTL_MS);
  return `${expires}.${sign(row, expires).toString("hex")}`;
}

export function isUnlocked(row: LockedRow, token: string | null | undefined, now = Date.now()): boolean {
  if (!row.lockHash) return true;
  const [expires, signature] = (token ?? "").split(".");
  if (!expires || !signature || !(Number(expires) > now)) return false;
  const given = Buffer.from(signature, "hex");
  const expected = sign(row, expires);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function unlockTokenFrom(req: Request): string | null {
  return req.headers.get(NOTE_UNLOCK_HEADER);
}

// The only shape of an entry that may be sent to the browser: never the
// lock columns, and none of the writing while it's locked.
export function toClientEntry(entry: NotebookEntry, unlocked = false) {
  const rest: Partial<NotebookEntry> = { ...entry };
  delete rest.lockHash;
  delete rest.lockFails;
  delete rest.lockedUntil;
  const locked = Boolean(entry.lockHash);
  if (!locked || unlocked) return { ...rest, locked };
  return { ...rest, locked, content: "", contentFormat: "plain", richContent: null, tags: "" };
}

// For things attached to an entry. "missing" covers entries that were
// deleted or belong to someone else.
export async function noteAccess(
  userId: string,
  entryId: string,
  token: string | null
): Promise<"ok" | "locked" | "missing"> {
  const row = await prisma.notebookEntry.findFirst({
    where: { id: entryId, userId },
    select: { id: true, userId: true, lockHash: true },
  });
  if (!row) return "missing";
  return isUnlocked(row, token) ? "ok" : "locked";
}

// Checks a password guess against `hash`, allowing MAX_UNLOCK_ATTEMPTS wrong
// ones before a cooldown. The attempt is counted *before* verifying so
// parallel requests can't sneak in extra guesses. Every write carries
// updatedAt along so unlocking never reorders the notebook.
export async function tryPassword(
  entry: NotebookEntry,
  password: string,
  hash: string
): Promise<"ok" | "wrong" | "cooldown"> {
  const { id, updatedAt } = entry;
  const now = new Date();
  if (entry.lockedUntil) {
    if (entry.lockedUntil > now) return "cooldown";
    await prisma.notebookEntry.updateMany({
      where: { id, lockedUntil: entry.lockedUntil },
      data: { lockFails: 0, lockedUntil: null, updatedAt },
    });
  }

  const startCooldownIfSpent = () =>
    prisma.notebookEntry.updateMany({
      where: { id, lockFails: { gte: MAX_UNLOCK_ATTEMPTS }, lockedUntil: null },
      data: { lockedUntil: new Date(now.getTime() + COOLDOWN_MS), updatedAt },
    });

  const reserved = await prisma.notebookEntry.updateMany({
    where: { id, lockFails: { lt: MAX_UNLOCK_ATTEMPTS } },
    data: { lockFails: { increment: 1 }, updatedAt },
  });
  if (reserved.count === 0) {
    await startCooldownIfSpent();
    return "cooldown";
  }

  if (!verifyPassword(password, hash)) {
    await startCooldownIfSpent();
    return "wrong";
  }
  await prisma.notebookEntry.updateMany({ where: { id }, data: { lockFails: 0, lockedUntil: null, updatedAt } });
  return "ok";
}
