import { Types } from "mongoose";
import { isMongoConfigured, tryConnectMongo } from "@/lib/db/mongoose";
import { AUDIT_SCHEMA_VERSION, calculateEventHash } from "@/lib/audit/chain";

export interface AuditEventInput {
  action: string;
  targetType: string;
  targetId?: string | Types.ObjectId;
  actorUserId?: string | Types.ObjectId;
  actorOrganizationId?: string | Types.ObjectId;
  organizationId?: string | Types.ObjectId;
  requestId?: string;
  ipHash?: string;
  userAgent?: string;
  result?: "success" | "failure";
  failureReason?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  /** Why the action was taken (decisions, overrides, rejections). */
  reason?: string;
  /** The order this event belongs to, when the caller knows it. Otherwise it is found from the target or metadata. */
  transactionId?: string | Types.ObjectId;
}

function toObjectId(value?: string | Types.ObjectId): Types.ObjectId | undefined {
  if (!value) return undefined;
  if (value instanceof Types.ObjectId) return value;
  if (!Types.ObjectId.isValid(value)) return undefined;
  return new Types.ObjectId(value);
}

function sanitizeMetadata(metadata?: Record<string, unknown>): Record<string, unknown> {
  if (!metadata) return {};
  // Never written to the audit trail: credentials, one-time codes, card and bank account numbers.
  const blocked = new Set(["password", "passwordhash", "token", "secret", "body", "content", "otp", "code", "pin", "cardnumber", "cvv", "accountnumber", "iban", "apikey", "authorization", "cookie"]);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (blocked.has(key.toLowerCase())) continue;
    if (typeof value === "string" && value.length > 500) {
      out[key] = `${value.slice(0, 500)}…`;
      continue;
    }
    out[key] = value;
  }
  return out;
}

export async function writeAuditEvent(input: AuditEventInput): Promise<string | null> {
  if (!isMongoConfigured()) {
    console.info("[audit]", {
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId?.toString(),
      actorUserId: input.actorUserId?.toString(),
      organizationId: input.organizationId?.toString(),
      requestId: input.requestId,
      metadata: sanitizeMetadata(input.metadata),
    });
    return null;
  }

  await tryConnectMongo();
  const { AuditEvent } = await import("@/models/AuditEvent");

  await ensureNoRetentionExpiry();
  const master = await resolveMaster(input);
  const base = {
    action: input.action,
    targetType: input.targetType,
    targetId: toObjectId(input.targetId),
    actorUserId: toObjectId(input.actorUserId),
    actorOrganizationId: toObjectId(input.actorOrganizationId),
    organizationId: toObjectId(input.organizationId),
    requestId: input.requestId,
    ipHash: input.ipHash,
    userAgent: input.userAgent,
    result: input.result ?? "success",
    failureReason: input.failureReason,
    before: input.before ? sanitizeMetadata(input.before) : undefined,
    after: input.after ? sanitizeMetadata(input.after) : undefined,
    metadata: sanitizeMetadata(input.metadata),
    reason: input.reason,
  };
  if (!master) {
    const doc = await AuditEvent.create(base);
    return doc._id.toString();
  }
  return chainInsert(AuditEvent, base, master);
}

let ttlChecked = false;
/**
 * Older databases were created with an index that deleted audit events after 7 years. Audit events must be kept
 * for at least 15 years, so that index is removed, once per process, if it is found.
 */
async function ensureNoRetentionExpiry() {
  if (ttlChecked) return;
  ttlChecked = true;
  try {
    const { AuditEvent } = await import("@/models/AuditEvent");
    const idx = await AuditEvent.collection.indexes();
    for (const i of idx) if (typeof i.expireAfterSeconds === "number" && i.name) await AuditEvent.collection.dropIndex(i.name);
  } catch (error) {
    ttlChecked = false;
    console.error("[audit] could not check the retention index", error);
  }
}

type Master = { masterTransactionId: string; stage?: string };

/** Finds the order an event belongs to: given directly, in the metadata, the target itself, or the target document. */
async function resolveMaster(input: AuditEventInput): Promise<Master | null> {
  try {
    const { Transaction, Document } = await import("@/models");
    let txId = toObjectId(input.transactionId) ?? toObjectId(input.metadata?.transactionId as string | undefined);
    if (!txId && input.targetType === "transaction") txId = toObjectId(input.targetId);
    if (!txId && input.targetType === "document") {
      const d = await Document.findById(toObjectId(input.targetId)).select("transactionId").lean();
      if (d?.transactionId) txId = d.transactionId as Types.ObjectId;
    }
    if (!txId) return null;
    const tx = await Transaction.findById(txId).select("transactionNumber currentStepKey").lean();
    if (!tx?.transactionNumber) return null;
    return { masterTransactionId: tx.transactionNumber, stage: tx.currentStepKey ?? undefined };
  } catch {
    return null;
  }
}

function moduleOf(action: string): string {
  return action.split(/[._]/)[0].toUpperCase();
}

/**
 * Appends one event to the order chain. The next sequence number and the previous hash come from the last event;
 * the unique index (order, sequence) stops two writers at once, so the loser simply retries.
 */
async function chainInsert(AuditEvent: typeof import("@/models/AuditEvent").AuditEvent, base: Record<string, unknown>, master: Master): Promise<string> {
  const { User, OrganizationMembership } = await import("@/models");
  let actorName: string | undefined;
  let actorRole: string | undefined;
  if (base.actorUserId) {
    const u = await User.findById(base.actorUserId).select("name").lean();
    actorName = u?.name ?? undefined;
    const m = await OrganizationMembership.findOne({ userId: base.actorUserId, status: "active" }).select("roles").lean();
    actorRole = m?.roles?.[0];
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    const last = await AuditEvent.findOne({ masterTransactionId: master.masterTransactionId }).sort({ sequence: -1 }).select("sequence eventHash").lean();
    const _id = new Types.ObjectId();
    const createdAt = new Date();
    const sequence = (last?.sequence ?? 0) + 1;
    const full = {
      ...base,
      _id,
      createdAt,
      masterTransactionId: master.masterTransactionId,
      sequence,
      module: moduleOf(String(base.action)),
      stage: master.stage,
      actorName,
      actorRole,
      previousEventHash: last?.eventHash,
      schemaVersion: AUDIT_SCHEMA_VERSION,
    };
    const eventHash = calculateEventHash({ ...full, eventId: String(_id), occurredAt: createdAt, action: String(base.action) } as never);
    try {
      await AuditEvent.create({ ...full, eventHash });
      return String(_id);
    } catch (error) {
      if ((error as { code?: number }).code === 11000 && attempt < 11) {
        await new Promise((r) => setTimeout(r, 5 + Math.random() * 25));
        continue;
      }
      throw error;
    }
  }
  throw new Error("audit_chain_busy");
}
