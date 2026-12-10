import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { hashPassword } from "@/lib/passwords";

// One in-memory row behind the Prisma calls the lock code makes, so these
// tests follow a note through lock → unlock → edit instead of asserting on
// individual mocked queries.
type Row = Record<string, unknown> & { lockHash: string | null; lockFails: number; lockedUntil: Date | null };
const db = { row: null as unknown as Row, accountHash: "" };

function matches(where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, want]) => {
    const have = db.row[key];
    if (want && typeof want === "object" && !(want instanceof Date)) {
      const range = want as { lt?: number; gte?: number };
      if (range.lt !== undefined) return (have as number) < range.lt;
      if (range.gte !== undefined) return (have as number) >= range.gte;
    }
    return have === want;
  });
}

const prismaMock = vi.hoisted(() => ({
  notebookEntry: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  user: { findUnique: vi.fn() },
  attachment: { findFirst: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn() },
}));
const authMock = vi.hoisted(() => ({ getCurrentUserId: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => authMock);

import { DELETE as removeLock, POST as lock } from "@/app/api/notebook/[id]/lock/route";
import { POST as unlock } from "@/app/api/notebook/[id]/unlock/route";
import { DELETE as deleteEntry, GET as getEntry, PATCH as patchEntry } from "@/app/api/notebook/[id]/route";
import { GET as listNotebook } from "@/app/api/notebook/route";
import { GET as getDaily } from "@/app/api/notebook/daily/route";
import { GET as listAttachments } from "@/app/api/attachments/route";
import { GET as getAttachment } from "@/app/api/attachments/[id]/route";
import { NOTE_UNLOCK_HEADER } from "@/lib/noteLockShared";

const UPDATED = new Date("2026-12-01T10:00:00.000Z");
const ctx = { params: Promise.resolve({ id: "n1" }) };

function req(method: string, body?: unknown, token?: string, url = "http://localhost/api/notebook/n1") {
  return new NextRequest(url, {
    method,
    headers: token ? { [NOTE_UNLOCK_HEADER]: token } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function lockNote(): Promise<string> {
  const res = await lock(req("POST", { password: "open sesame" }), ctx);
  expect(res.status).toBe(200);
  return (await res.json()).unlockToken;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SECRET", "test-secret");
  vi.useRealTimers();
  authMock.getCurrentUserId.mockResolvedValue("u1");
  db.accountHash = hashPassword("account-pw");
  db.row = {
    id: "n1",
    userId: "u1",
    title: "Card",
    content: "R800",
    contentFormat: "plain",
    richContent: null,
    entryType: "note",
    journalDate: null,
    tags: "money",
    pinned: false,
    createdAt: UPDATED,
    updatedAt: UPDATED,
    lockHash: null,
    lockFails: 0,
    lockedUntil: null,
  };
  const n = prismaMock.notebookEntry;
  n.findFirst.mockImplementation(async ({ where }) => (where.journalDate || matches(where) ? { ...db.row } : null));
  n.findUnique.mockImplementation(async () => ({ ...db.row }));
  n.findMany.mockImplementation(async () => [{ ...db.row }]);
  n.count.mockResolvedValue(1);
  n.deleteMany.mockResolvedValue({ count: 1 });
  n.updateMany.mockImplementation(async ({ where, data }) => {
    if (!matches(where)) return { count: 0 };
    const { lockFails, ...rest } = data;
    Object.assign(db.row, rest);
    if (typeof lockFails === "number") db.row.lockFails = lockFails;
    else if (lockFails?.increment) db.row.lockFails += lockFails.increment;
    return { count: 1 };
  });
  prismaMock.user.findUnique.mockImplementation(async () => ({ passwordHash: db.accountHash }));
  prismaMock.attachment.findFirst.mockResolvedValue({
    id: "a1",
    linkedType: "notebook",
    linkedId: "n1",
    mimeType: "text/plain",
    fileName: "a",
    fileSize: 1,
    data: Buffer.from("x"),
  });
  prismaMock.attachment.findMany.mockResolvedValue([]);
});

describe("private notes", () => {
  it("hides the writing, tags and lock columns everywhere until unlocked", async () => {
    await lockNote();
    const dailyUrl = "http://localhost/api/notebook/daily?date=2026-12-01";
    const bodies = [
      await (await getEntry(req("GET"), ctx)).json(),
      await (await getDaily(req("GET", undefined, undefined, dailyUrl))).json(),
      (await (await listNotebook(req("GET", undefined, undefined, "http://localhost/api/notebook"))).json()).entries[0],
    ];
    for (const body of bodies) {
      expect(body).toMatchObject({ title: "Card", locked: true, tags: "" });
      expect(JSON.stringify(body)).not.toMatch(/R800|money|lockHash|lockFails|lockedUntil/);
    }
  });

  it("opens and saves with the right password", async () => {
    await lockNote();
    const { unlockToken } = await (await unlock(req("POST", { password: "open sesame" }), ctx)).json();
    expect((await (await getEntry(req("GET", undefined, unlockToken), ctx)).json()).content).toBe("R800");
    const res = await patchEntry(req("PATCH", { content: "R900" }, unlockToken), ctx);
    expect(res.status).toBe(200);
    expect(db.row.content).toBe("R900");
  });

  it("refuses edits, deletes and attachments without a valid token", async () => {
    const token = await lockNote();
    for (const bad of [undefined, "x", `${token.slice(0, -2)}`, `9${token}`]) {
      expect((await patchEntry(req("PATCH", { content: "hacked" }, bad), ctx)).status).toBe(423);
      expect((await deleteEntry(req("DELETE", undefined, bad), ctx)).status).toBe(423);
      expect((await getAttachment(req("GET", undefined, bad), ctx)).status).toBe(423);
      const listUrl = "http://localhost/api/attachments?linkedType=notebook&linkedId=n1";
      expect((await listAttachments(req("GET", undefined, bad, listUrl))).status).toBe(423);
    }
    expect(db.row.content).toBe("R800");
    expect((await getAttachment(req("GET", undefined, token), ctx)).status).toBe(200);
  });

  it("won't let an existing password be replaced", async () => {
    await lockNote();
    const before = db.row.lockHash;
    expect((await lock(req("POST", { password: "new one" }), ctx)).status).toBe(409);
    expect(db.row.lockHash).toBe(before);
  });

  it("rejects a too-short password", async () => {
    expect((await lock(req("POST", { password: "abc" }), ctx)).status).toBe(400);
    expect(db.row.lockHash).toBeNull();
  });

  it("pauses after five wrong guesses, even for the right password, then recovers", async () => {
    await lockNote();
    for (let i = 0; i < 5; i++) expect((await unlock(req("POST", { password: "nope" }), ctx)).status).toBe(403);
    expect((await unlock(req("POST", { password: "open sesame" }), ctx)).status).toBe(429);
    vi.useFakeTimers({ now: Date.now() + 6 * 60_000, toFake: ["Date"] });
    expect((await unlock(req("POST", { password: "open sesame" }), ctx)).status).toBe(200);
    expect(db.row.lockFails).toBe(0);
  });

  it("removes the lock with the account password, not the wrong one", async () => {
    await lockNote();
    expect((await removeLock(req("DELETE"), ctx)).status).toBe(423);
    expect((await removeLock(req("DELETE", { accountPassword: "wrong" }), ctx)).status).toBe(403);
    expect((await removeLock(req("DELETE", { accountPassword: "account-pw" }), ctx)).status).toBe(200);
    expect(db.row.lockHash).toBeNull();
  });

  it("old tokens stop working once the password changes", async () => {
    const token = await lockNote();
    expect((await removeLock(req("DELETE", undefined, token), ctx)).status).toBe(200);
    await lockNote();
    expect((await patchEntry(req("PATCH", { content: "x" }, token), ctx)).status).toBe(423);
  });

  it("locking and unlocking never changes the note's edited time", async () => {
    const token = await lockNote();
    await unlock(req("POST", { password: "nope" }), ctx);
    await unlock(req("POST", { password: "open sesame" }), ctx);
    await removeLock(req("DELETE", undefined, token), ctx);
    for (const [args] of prismaMock.notebookEntry.updateMany.mock.calls) {
      expect(args.data.updatedAt).toEqual(UPDATED);
    }
  });
});
