import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // Never select passwordHash — it's useless to an admin (scrypt is one-way)
  // and has no business leaving the server.
  const users = await prisma.user.findMany({
    orderBy: { username: "asc" },
    select: {
      id: true,
      username: true,
      createdAt: true,
      _count: { select: { todos: true, scheduleItems: true, habits: true, notebookEntries: true } },
    },
  });
  return NextResponse.json(users);
}
