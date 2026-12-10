import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/auth";

// Admins are named in the ADMIN_USERNAMES env var (comma-separated, case-
// insensitive) rather than a database column, so only someone with access to
// the deployment's environment variables can grant admin — never an API call.
export function isAdminUsername(username: string): boolean {
  const admins = (process.env.ADMIN_USERNAMES ?? "")
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(username.toLowerCase());
}

// Route handlers only. Returns the logged-in admin, or null for anyone else
// (including logged-out requests) so callers can answer 403 either way.
export async function getCurrentAdmin(): Promise<{ id: string; username: string } | null> {
  const userId = await getCurrentUserId();
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true },
  });
  if (!user || !isAdminUsername(user.username)) return null;
  return user;
}
