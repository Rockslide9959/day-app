import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { hashPassword } from "@/lib/passwords";
import { createUnlockToken, isUnlocked, tryPassword, unlockTokenFrom } from "@/lib/noteLock";
import { MAX_NOTE_PASSWORD, MIN_NOTE_PASSWORD } from "@/lib/noteLockShared";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

// Makes a note private with its own password. Returns an unlock token so
// the note stays open on the page that just locked it.
export async function POST(req: NextRequest, { params }: Context) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const password = typeof body?.password === "string" ? body.password : "";
  if (password.length < MIN_NOTE_PASSWORD || password.length > MAX_NOTE_PASSWORD) {
    return NextResponse.json({ error: `Use at least ${MIN_NOTE_PASSWORD} characters` }, { status: 400 });
  }

  const entry = await prisma.notebookEntry.findFirst({ where: { id, userId } });
  if (!entry) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const lockHash = hashPassword(password);
  // `lockHash: null` in the filter: an already-private note can't have its
  // password replaced without opening it first.
  const result = await prisma.notebookEntry.updateMany({
    where: { id, userId, lockHash: null },
    data: { lockHash, lockFails: 0, lockedUntil: null, updatedAt: entry.updatedAt },
  });
  if (result.count === 0) return NextResponse.json({ error: "This note is already private" }, { status: 409 });
  return NextResponse.json({ unlockToken: createUnlockToken({ id, userId, lockHash }) });
}

// Makes a note public again: either it's already open (unlock token), or
// its password was forgotten and the account password is given instead.
export async function DELETE(req: NextRequest, { params }: Context) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const entry = await prisma.notebookEntry.findFirst({ where: { id, userId } });
  if (!entry) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!isUnlocked(entry, unlockTokenFrom(req))) {
    const body = await req.json().catch(() => null);
    const accountPassword = typeof body?.accountPassword === "string" ? body.accountPassword : "";
    if (!accountPassword) return NextResponse.json({ error: "Enter your account password" }, { status: 423 });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const result = await tryPassword(entry, accountPassword, user.passwordHash);
    if (result === "cooldown") {
      return NextResponse.json({ error: "Too many tries. Wait 5 minutes, then try again." }, { status: 429 });
    }
    if (result === "wrong") {
      return NextResponse.json({ error: "That isn't your account password" }, { status: 403 });
    }
  }

  await prisma.notebookEntry.updateMany({
    where: { id, userId },
    data: { lockHash: null, lockFails: 0, lockedUntil: null, updatedAt: entry.updatedAt },
  });
  return NextResponse.json({ ok: true });
}
