import { describe, expect, it } from "vitest";
import { hashCheck, stableStringify } from "@/lib/shipments/tracking-evidence";

describe("tracking evidence chain", () => {
  it("gives the same text whatever the key order, and ignores undefined", () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: undefined, e: [3, { z: 1, y: 2 }] } })).toBe(stableStringify({ a: { e: [3, { y: 2, z: 1 }], d: 2 }, b: 1 }));
  });

  it("each record depends on the one before it", () => {
    const first = hashCheck("", { status: "at sea", port: "Penang" });
    const second = hashCheck(first, { status: "arrived", port: "Toronto" });
    expect(first).toHaveLength(64);
    expect(hashCheck(first, { status: "arrived", port: "Toronto" })).toBe(second);
    // changing an earlier record changes every hash after it
    const tampered = hashCheck("", { status: "at sea", port: "Singapore" });
    expect(tampered).not.toBe(first);
    expect(hashCheck(tampered, { status: "arrived", port: "Toronto" })).not.toBe(second);
  });

  it("any change to what was shown changes the hash", () => {
    expect(hashCheck("x", { lastLocation: "Atlantic" })).not.toBe(hashCheck("x", { lastLocation: "Pacific" }));
  });
});
