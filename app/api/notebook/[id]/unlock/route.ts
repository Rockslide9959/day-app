import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";
import { createUnlockToken, tryPassword } from "@/lib/noteLock";
import { MAX_NOTE_PASSWORD } from "@/lib/noteLockShared";

export const dynamic = "force-dynamic";

// Trades a private note's password for the token that opens it.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const password = typeof body?.password === "string" ? body.password : "";
  if (!password || password.length > MAX_NOTE_PASSWORD) {
    return NextResponse.json({ error: "Enter this note's password" }, { status: 400 });
  }

  const entry = await prisma.notebookEntry.findFirst({ where: { id, userId } });
  if (!entry) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!entry.lockHash) return NextResponse.json({ unlockToken: null });

  const result = await tryPassword(entry, password, entry.lockHash);
  if (result === "cooldown") {
    return NextResponse.json({ error: "Too many tries. Wait 5 minutes, then try again." }, { status: 429 });
  }
  if (result === "wrong") return NextResponse.json({ error: "That password isn't right" }, { status: 403 });
  return NextResponse.json({ unlockToken: createUnlockToken(entry) });
}
