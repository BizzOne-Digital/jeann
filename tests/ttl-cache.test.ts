import { describe, expect, it, vi } from "vitest";
import { clearTtlCache, ttlCached } from "@/lib/cache/ttl-cache";

describe("ttlCached", () => {
  it("reads once while fresh, shares simultaneous reads, and never keeps a failure", async () => {
    clearTtlCache();
    const read = vi.fn(async () => { await new Promise((r) => setTimeout(r, 10)); return 7; });
    const [a, b] = await Promise.all([ttlCached("k", 1000, read), ttlCached("k", 1000, read)]);
    expect([a, b]).toEqual([7, 7]);
    expect(await ttlCached("k", 1000, read)).toBe(7);
    expect(read).toHaveBeenCalledTimes(1);

    const bad = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce("ok");
    await expect(ttlCached("f", 1000, bad)).rejects.toThrow("db down");
    expect(await ttlCached("f", 1000, bad)).toBe("ok");
    expect(bad).toHaveBeenCalledTimes(2);
  });

  it("reads again after the time is up", async () => {
    clearTtlCache();
    const read = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    expect(await ttlCached("t", 5, read)).toBe(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(await ttlCached("t", 5, read)).toBe(2);
  });
});
