import { createHash } from "node:crypto";

export const AUDIT_SCHEMA_VERSION = 1;

/**
 * Stable text of any value: object keys sorted, dates and ids as text, undefined left out. An empty object is left out
 * of its parent, because the database drops empty objects when it saves, and the text must be the same before and after.
 */
export function canonicalJson(value: unknown): string {
  const plain = JSON.parse(JSON.stringify(value ?? null));
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map((x) => sort(x) ?? null);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v as object).sort()) {
        const x = sort((v as Record<string, unknown>)[k]);
        if (x !== undefined) out[k] = x;
      }
      return Object.keys(out).length ? out : undefined;
    }
    return v;
  };
  return JSON.stringify(sort(plain) ?? null);
}

export type HashableEvent = {
  eventId: string;
  masterTransactionId: string;
  sequence: number;
  occurredAt: Date | string;
  action: string;
  module?: string | null;
  stage?: string | null;
  targetType?: string | null;
  targetId?: unknown;
  actorUserId?: unknown;
  actorName?: string | null;
  actorRole?: string | null;
  organizationId?: unknown;
  result?: string | null;
  reason?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  previousEventHash?: string | null;
  schemaVersion?: number | null;
};

const emptyToNull = (v: unknown) => (canonicalJson(v) === "null" ? null : v);

/** The hash of one event. It covers the event itself and the hash of the event before it, so any change shows. */
export function calculateEventHash(e: HashableEvent): string {
  const input = {
    eventId: e.eventId,
    masterTransactionId: e.masterTransactionId,
    sequence: e.sequence,
    occurredAt: new Date(e.occurredAt).toISOString(),
    action: e.action,
    module: e.module ?? null,
    stage: e.stage ?? null,
    targetType: e.targetType ?? null,
    targetId: e.targetId ? String(e.targetId) : null,
    actorUserId: e.actorUserId ? String(e.actorUserId) : null,
    actorName: e.actorName ?? null,
    actorRole: e.actorRole ?? null,
    organizationId: e.organizationId ? String(e.organizationId) : null,
    result: e.result ?? null,
    reason: e.reason ?? null,
    before: emptyToNull(e.before),
    after: emptyToNull(e.after),
    metadata: emptyToNull(e.metadata),
    previousEventHash: e.previousEventHash ?? null,
    schemaVersion: e.schemaVersion ?? AUDIT_SCHEMA_VERSION,
  };
  return createHash("sha256").update(canonicalJson(input)).digest("hex");
}

export type ChainProblem = { sequence: number | null; eventId?: string; problem: "hash_mismatch" | "broken_link" | "missing_sequence" | "duplicate_sequence" | "first_event_has_previous" };

/** Checks one transaction's events (in sequence order): every hash, every link, no gap, no duplicate. */
export function verifyChain(events: (HashableEvent & { eventHash?: string | null })[]): { ok: boolean; checked: number; problems: ChainProblem[] } {
  const problems: ChainProblem[] = [];
  let prev: (HashableEvent & { eventHash?: string | null }) | null = null;
  for (const e of events) {
    if (prev && e.sequence === prev.sequence) problems.push({ sequence: e.sequence, eventId: e.eventId, problem: "duplicate_sequence" });
    else if (prev && e.sequence !== prev.sequence + 1) problems.push({ sequence: e.sequence, eventId: e.eventId, problem: "missing_sequence" });
    else if (!prev && e.sequence !== 1) problems.push({ sequence: e.sequence, eventId: e.eventId, problem: "missing_sequence" });
    if (!prev && e.previousEventHash) problems.push({ sequence: e.sequence, eventId: e.eventId, problem: "first_event_has_previous" });
    if (prev && (e.previousEventHash ?? null) !== (prev.eventHash ?? null)) problems.push({ sequence: e.sequence, eventId: e.eventId, problem: "broken_link" });
    if (calculateEventHash(e) !== e.eventHash) problems.push({ sequence: e.sequence, eventId: e.eventId, problem: "hash_mismatch" });
    prev = e;
  }
  return { ok: problems.length === 0, checked: events.length, problems };
}
