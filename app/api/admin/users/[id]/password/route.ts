import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/passwords";
import { getCurrentAdmin } from "@/lib/admin";
import { validatePassword } from "@/lib/validation";

export const dynamic = "force-dynamic";

// Admin-set password for an account whose owner forgot theirs. Unlike
// /api/auth/change-password there's no current password to check — the
// admin gate is the authorization.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
  const passwordError = validatePassword(newPassword);
  if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });

  const { id } = await params;
  const result = await prisma.user.updateMany({
    where: { id },
    data: { passwordHash: hashPassword(newPassword) },
  });
  if (result.count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
