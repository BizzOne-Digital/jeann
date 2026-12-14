import { describe, expect, it } from "vitest";
import { calculateEventHash, canonicalJson, verifyChain, type HashableEvent } from "@/lib/audit/chain";

function build(n: number) {
  const out: (HashableEvent & { eventHash: string })[] = [];
  let prev: string | undefined;
  for (let i = 1; i <= n; i++) {
    const e: HashableEvent = {
      eventId: "e" + i, masterTransactionId: "FK-T-1", sequence: i, occurredAt: new Date(Date.UTC(2026, 0, i)),
      action: "document.sent", module: "DOCUMENT", targetType: "document", targetId: "d1", actorUserId: "u1", actorName: "Ali",
      result: "success", metadata: { b: 2, a: { z: 1, y: [3, 2] } }, previousEventHash: prev, schemaVersion: 1,
    };
    const eventHash = calculateEventHash(e);
    out.push({ ...e, eventHash });
    prev = eventHash;
  }
  return out;
}

describe("audit chain", () => {
  it("hashes the same event the same way whatever the key order", () => {
    expect(canonicalJson({ b: 1, a: { d: 1, c: 2 } })).toBe(canonicalJson({ a: { c: 2, d: 1 }, b: 1 }));
    const a = build(1)[0];
    expect(calculateEventHash({ ...a, metadata: { a: { y: [3, 2], z: 1 }, b: 2 } })).toBe(a.eventHash);
  });
  it("accepts an untouched chain", () => {
    expect(verifyChain(build(5))).toMatchObject({ ok: true, checked: 5 });
  });
  it("detects a changed field", () => {
    const c = build(5);
    c[2] = { ...c[2], metadata: { changed: true } };
    const r = verifyChain(c);
    expect(r.ok).toBe(false);
    expect(r.problems.some((p) => p.problem === "hash_mismatch" && p.sequence === 3)).toBe(true);
  });
  it("detects a deleted event", () => {
    const c = build(5);
    c.splice(2, 1);
    const r = verifyChain(c);
    expect(r.ok).toBe(false);
    expect(r.problems.map((p) => p.problem)).toContain("missing_sequence");
  });
  it("detects reordering and duplicates", () => {
    const c = build(4);
    expect(verifyChain([c[0], c[2], c[1], c[3]]).ok).toBe(false);
    expect(verifyChain([c[0], c[1], c[1], c[2]]).ok).toBe(false);
  });
  it("detects a rewritten history (every hash recomputed but the link broken)", () => {
    const c = build(3);
    const forged = { ...c[1], metadata: { forged: true } };
    forged.eventHash = calculateEventHash(forged);
    expect(verifyChain([c[0], forged, c[2]]).problems.map((p) => p.problem)).toContain("broken_link");
  });
});

describe("empty objects", () => {
  it("hash the same whether or not an empty object is stored", () => {
    const base: HashableEvent = { eventId: "e", masterTransactionId: "T", sequence: 1, occurredAt: new Date(0), action: "a", metadata: { rows: 2, filters: {} } };
    const stored: HashableEvent = { ...base, metadata: { rows: 2 } };
    expect(calculateEventHash(base)).toBe(calculateEventHash(stored));
    expect(calculateEventHash({ ...base, metadata: {} })).toBe(calculateEventHash({ ...base, metadata: undefined }));
  });
});
