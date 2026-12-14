import { describe, expect, it } from "vitest";
import { AuditEvent } from "@/models/AuditEvent";

describe("audit events are append-only in the application", () => {
  it("refuses every update and delete the model offers", async () => {
    const id = "64b000000000000000000001";
    await expect(AuditEvent.updateOne({ _id: id }, { $set: { action: "x" } })).rejects.toThrow("audit_events_are_append_only");
    await expect(AuditEvent.updateMany({}, { $set: { action: "x" } })).rejects.toThrow("audit_events_are_append_only");
    await expect(AuditEvent.findOneAndUpdate({ _id: id }, { $set: { action: "x" } })).rejects.toThrow("audit_events_are_append_only");
    await expect(AuditEvent.deleteOne({ _id: id })).rejects.toThrow("audit_events_are_append_only");
    await expect(AuditEvent.deleteMany({})).rejects.toThrow("audit_events_are_append_only");
    await expect(AuditEvent.findOneAndDelete({ _id: id })).rejects.toThrow("audit_events_are_append_only");
    await expect(AuditEvent.replaceOne({ _id: id }, { action: "x" })).rejects.toThrow("audit_events_are_append_only");
  });
  it("has no expiry index", () => {
    const withTtl = AuditEvent.schema.indexes().filter(([, opts]) => opts && "expireAfterSeconds" in opts);
    expect(withTtl).toHaveLength(0);
  });
});
