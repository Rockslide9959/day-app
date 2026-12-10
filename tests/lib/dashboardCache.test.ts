import { describe, expect, it } from "vitest";
import { clearDashboardCache, readDashboardCache, writeDashboardCache } from "@/lib/dashboardCache";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("dashboardCache", () => {
  it("round-trips a snapshot for the same date", () => {
    const s = memoryStorage();
    writeDashboardCache("2026-11-08", { todos: [1, 2] }, s);
    expect(readDashboardCache("2026-11-08", s)).toEqual({ todos: [1, 2] });
  });

  it("ignores a snapshot from a different date", () => {
    const s = memoryStorage();
    writeDashboardCache("2026-11-07", { todos: [1] }, s);
    expect(readDashboardCache("2026-11-08", s)).toBeNull();
  });

  it("returns null after clearing", () => {
    const s = memoryStorage();
    writeDashboardCache("2026-11-08", { todos: [] }, s);
    clearDashboardCache(s);
    expect(readDashboardCache("2026-11-08", s)).toBeNull();
  });

  it("tolerates corrupt data and missing or throwing storage", () => {
    const s = memoryStorage();
    s.setItem("day:dashboard-cache:v1", "{not json");
    expect(readDashboardCache("2026-11-08", s)).toBeNull();
    expect(readDashboardCache("2026-11-08", null)).toBeNull();
    const throwing = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("quota"); },
      removeItem: () => { throw new Error("blocked"); },
    };
    expect(readDashboardCache("2026-11-08", throwing)).toBeNull();
    expect(() => writeDashboardCache("2026-11-08", {}, throwing)).not.toThrow();
    expect(() => clearDashboardCache(throwing)).not.toThrow();
  });
});
