import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { AUDIT_SCHEMA_VERSION, calculateEventHash, verifyChain, type HashableEvent } from "@/lib/audit/chain";

export type TrailFilters = { action?: string; module?: string; stage?: string; actorUserId?: string; dateFrom?: string; dateTo?: string; result?: string };

/** An order given as its internal id or as its order number. */
export async function resolveMasterId(ref: string): Promise<{ masterTransactionId: string; transactionId: string } | null> {
  await tryConnectMongo();
  const { Transaction } = await import("@/models");
  const tx = Types.ObjectId.isValid(ref) && /^[a-f0-9]{24}$/i.test(ref)
    ? await Transaction.findById(ref).select("transactionNumber").lean()
    : await Transaction.findOne({ transactionNumber: ref }).select("transactionNumber").lean();
  return tx?.transactionNumber ? { masterTransactionId: tx.transactionNumber, transactionId: String(tx._id) } : null;
}

function filterOf(master: string, f: TrailFilters) {
  const q: Record<string, unknown> = { masterTransactionId: master };
  if (f.action) q.action = f.action;
  if (f.module) q.module = f.module.toUpperCase();
  if (f.stage) q.stage = f.stage;
  if (f.result === "success" || f.result === "failure") q.result = f.result;
  if (f.actorUserId && Types.ObjectId.isValid(f.actorUserId)) q.actorUserId = new Types.ObjectId(f.actorUserId);
  const range: Record<string, Date> = {};
  if (f.dateFrom && !Number.isNaN(Date.parse(f.dateFrom))) range.$gte = new Date(f.dateFrom);
  if (f.dateTo && !Number.isNaN(Date.parse(f.dateTo))) range.$lte = new Date(f.dateTo);
  if (Object.keys(range).length) q.createdAt = range;
  return q;
}

export async function trailPage(master: string, filters: TrailFilters, afterSequence: number, limit: number) {
  await tryConnectMongo();
  const { AuditEvent } = await import("@/models");
  const q = { ...filterOf(master, filters), ...(afterSequence > 0 ? { sequence: { $gt: afterSequence } } : {}) };
  const rows = await AuditEvent.find(q).sort({ sequence: 1 }).limit(limit + 1).lean();
  const total = await AuditEvent.countDocuments(filterOf(master, filters));
  const items = rows.slice(0, limit);
  return { items, total, nextAfter: rows.length > limit ? items[items.length - 1].sequence ?? null : null };
}

export async function verifyTransactionTrail(master: string) {
  await tryConnectMongo();
  const { AuditEvent } = await import("@/models");
  const events = await AuditEvent.find({ masterTransactionId: master }).sort({ sequence: 1, createdAt: 1 }).lean();
  const result = verifyChain(events.map((e) => ({ ...e, eventId: String(e._id), occurredAt: e.createdAt, masterTransactionId: master, sequence: e.sequence ?? 0 }) as HashableEvent & { eventHash?: string | null }));
  return { masterTransactionId: master, ...result, verifiedAt: new Date().toISOString() };
}

const COLUMNS = ["sequence", "occurredAt", "masterTransactionId", "actorName", "actorRole", "actorUserId", "action", "module", "stage", "targetType", "targetId", "result", "failureReason", "reason", "before", "after", "details", "previousEventHash", "eventHash"] as const;

function cell(v: unknown): string {
  let s = v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  // A spreadsheet must never run a cell as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function exportTrail(master: string, filters: TrailFilters, format: "csv" | "json") {
  await tryConnectMongo();
  const { AuditEvent } = await import("@/models");
  const events = await AuditEvent.find(filterOf(master, filters)).sort({ sequence: 1 }).lean();
  const rows = events.map((e) => ({
    sequence: e.sequence,
    occurredAt: e.createdAt?.toISOString(),
    masterTransactionId: e.masterTransactionId,
    actorName: e.actorName,
    actorRole: e.actorRole,
    actorUserId: e.actorUserId ? String(e.actorUserId) : "",
    action: e.action,
    module: e.module,
    stage: e.stage,
    targetType: e.targetType,
    targetId: e.targetId ? String(e.targetId) : "",
    result: e.result,
    failureReason: e.failureReason,
    reason: e.reason,
    before: e.before,
    after: e.after,
    details: e.metadata,
    previousEventHash: e.previousEventHash,
    eventHash: e.eventHash,
  }));
  const body = format === "json"
    ? JSON.stringify({ masterTransactionId: master, generatedAt: new Date().toISOString(), schemaVersion: AUDIT_SCHEMA_VERSION, events: rows }, null, 2)
    : [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => cell((r as Record<string, unknown>)[c])).join(","))].join("\r\n");
  return { body, rows: rows.length, sha256: createHash("sha256").update(body).digest("hex") };
}

/**
 * One-time migration for events written before the chain existed: puts them in order (oldest first) at the end of
 * their order's chain. It writes through the raw collection because the model refuses every update. Safe to run again.
 */
export async function backfillAuditChains(limit = 5000) {
  await tryConnectMongo();
  const { AuditEvent, Transaction, Document } = await import("@/models");
  // Only events that can belong to an order (login, registration and similar have none and stay outside the chains).
  const loose = await AuditEvent.find({ masterTransactionId: { $exists: false }, $or: [{ "metadata.transactionId": { $type: "string" } }, { targetType: { $in: ["transaction", "document"] } }] }).sort({ createdAt: 1, _id: 1 }).limit(limit).lean();
  const docTx = new Map<string, string | null>();
  const txNum = new Map<string, { number: string; stage?: string } | null>();
  const byMaster = new Map<string, typeof loose>();
  for (const e of loose) {
    let txId: string | null = null;
    const m = (e.metadata as { transactionId?: unknown } | undefined)?.transactionId;
    if (typeof m === "string" && /^[a-f0-9]{24}$/i.test(m)) txId = m;
    else if (e.targetType === "transaction" && e.targetId) txId = String(e.targetId);
    else if (e.targetType === "document" && e.targetId) {
      const k = String(e.targetId);
      if (!docTx.has(k)) docTx.set(k, (await Document.findById(k).select("transactionId").lean())?.transactionId?.toString() ?? null);
      txId = docTx.get(k) ?? null;
    }
    if (!txId) continue;
    if (!txNum.has(txId)) {
      const t = await Transaction.findById(txId).select("transactionNumber currentStepKey").lean();
      txNum.set(txId, t?.transactionNumber ? { number: t.transactionNumber, stage: t.currentStepKey ?? undefined } : null);
    }
    const t = txNum.get(txId);
    if (!t) continue;
    const list = byMaster.get(t.number) ?? [];
    list.push({ ...e, stage: t.stage } as never);
    byMaster.set(t.number, list);
  }
  let updated = 0;
  for (const [master, list] of byMaster) {
    const last = await AuditEvent.findOne({ masterTransactionId: master }).sort({ sequence: -1 }).select("sequence eventHash").lean();
    let seq = last?.sequence ?? 0;
    let prev = last?.eventHash;
    for (const e of list) {
      seq += 1;
      const module = String(e.action).split(/[._]/)[0].toUpperCase();
      const stage = (e as { stage?: string }).stage;
      const eventHash = calculateEventHash({ ...e, eventId: String(e._id), occurredAt: e.createdAt, masterTransactionId: master, sequence: seq, module, stage, previousEventHash: prev, schemaVersion: AUDIT_SCHEMA_VERSION } as never);
      await AuditEvent.collection.updateOne({ _id: e._id }, { $set: { masterTransactionId: master, sequence: seq, module, stage, previousEventHash: prev, eventHash, schemaVersion: AUDIT_SCHEMA_VERSION } });
      prev = eventHash;
      updated += 1;
    }
  }
  return { scanned: loose.length, chained: updated, notLinkedToAnOrder: loose.length - updated };
}
