import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const prismaMock = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn(),
  },
}));

const authMock = vi.hoisted(() => ({ getCurrentUserId: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => authMock);

import { GET as listUsers } from "@/app/api/admin/users/route";
import { POST as resetPassword } from "@/app/api/admin/users/[id]/password/route";
import { isAdminUsername } from "@/lib/admin";
import { verifyPassword } from "@/lib/passwords";

function loginAs(username: string | null) {
  authMock.getCurrentUserId.mockResolvedValue(username ? `id-${username}` : null);
  prismaMock.user.findUnique.mockResolvedValue(username ? { id: `id-${username}`, username } : null);
}

function resetRequest(body: unknown) {
  return new NextRequest("http://localhost/api/admin/users/friend-1/password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const params = { params: Promise.resolve({ id: "friend-1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ADMIN_USERNAMES = "Boss, other-admin";
});

afterEach(() => {
  delete process.env.ADMIN_USERNAMES;
});

describe("isAdminUsername", () => {
  it("matches names from ADMIN_USERNAMES case-insensitively, ignoring spaces", () => {
    expect(isAdminUsername("boss")).toBe(true);
    expect(isAdminUsername("OTHER-ADMIN")).toBe(true);
    expect(isAdminUsername("friend")).toBe(false);
  });

  it("treats everyone as a non-admin when the env var is unset", () => {
    delete process.env.ADMIN_USERNAMES;
    expect(isAdminUsername("boss")).toBe(false);
  });
});

describe("GET /api/admin/users", () => {
  it("lists accounts for an admin without ever selecting password hashes", async () => {
    loginAs("boss");
    prismaMock.user.findMany.mockResolvedValue([{ id: "friend-1", username: "friend" }]);

    const res = await listUsers();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: "friend-1", username: "friend" }]);
    const { select } = prismaMock.user.findMany.mock.calls[0][0];
    expect(select.passwordHash).toBeUndefined();
  });

  it("forbids non-admins and logged-out requests", async () => {
    loginAs("friend");
    expect((await listUsers()).status).toBe(403);
    loginAs(null);
    expect((await listUsers()).status).toBe(403);
    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/users/[id]/password", () => {
  it("lets an admin set a new password that then verifies", async () => {
    loginAs("boss");
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    const res = await resetPassword(resetRequest({ newPassword: "brand-new-pass" }), params);

    expect(res.status).toBe(200);
    const { where, data } = prismaMock.user.updateMany.mock.calls[0][0];
    expect(where).toEqual({ id: "friend-1" });
    expect(verifyPassword("brand-new-pass", data.passwordHash)).toBe(true);
  });

  it("forbids non-admins", async () => {
    loginAs("friend");
    const res = await resetPassword(resetRequest({ newPassword: "brand-new-pass" }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  it("rejects a weak password", async () => {
    loginAs("boss");
    const res = await resetPassword(resetRequest({ newPassword: "short" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown account", async () => {
    loginAs("boss");
    prismaMock.user.updateMany.mockResolvedValue({ count: 0 });
    const res = await resetPassword(resetRequest({ newPassword: "brand-new-pass" }), params);
    expect(res.status).toBe(404);
  });
});
