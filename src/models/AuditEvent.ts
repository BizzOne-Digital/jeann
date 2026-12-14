import { Schema, model, models, Types } from "mongoose";

export interface IAuditEvent {
  actorUserId?: Types.ObjectId;
  actorOrganizationId?: Types.ObjectId;
  action: string;
  targetType?: string;
  targetId?: Types.ObjectId;
  organizationId?: Types.ObjectId;
  requestId?: string;
  ipHash?: string;
  userAgent?: string;
  result: "success" | "failure";
  failureReason?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  /** Business reference of the transaction (the order number). Events of one transaction form one hash chain. */
  masterTransactionId?: string;
  /** 1, 2, 3 ... within the transaction. Unique together with masterTransactionId. */
  sequence?: number;
  module?: string;
  stage?: string;
  actorName?: string;
  actorRole?: string;
  reason?: string;
  previousEventHash?: string;
  eventHash?: string;
  schemaVersion?: number;
}

export type AuditEventLean = IAuditEvent & { _id: Types.ObjectId };

const auditEventSchema = new Schema<IAuditEvent>(
  {
    actorUserId: { type: Schema.Types.ObjectId, ref: "User" },
    actorOrganizationId: { type: Schema.Types.ObjectId, ref: "Organization" },
    action: { type: String, required: true, trim: true },
    targetType: { type: String, trim: true },
    targetId: { type: Schema.Types.ObjectId },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization" },
    requestId: { type: String, trim: true },
    ipHash: { type: String },
    userAgent: { type: String },
    result: { type: String, enum: ["success", "failure"], default: "success" },
    failureReason: { type: String },
    before: { type: Schema.Types.Mixed },
    after: { type: Schema.Types.Mixed },
    metadata: { type: Schema.Types.Mixed },
    createdAt: { type: Date, required: true, default: () => new Date() },
    masterTransactionId: { type: String, trim: true },
    sequence: { type: Number },
    module: { type: String, trim: true },
    stage: { type: String, trim: true },
    actorName: { type: String, trim: true },
    actorRole: { type: String, trim: true },
    reason: { type: String },
    previousEventHash: { type: String },
    eventHash: { type: String },
    schemaVersion: { type: Number },
  },
  { timestamps: false },
);

auditEventSchema.index({ organizationId: 1, createdAt: -1 });
auditEventSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
auditEventSchema.index({ actorUserId: 1, createdAt: -1 });
auditEventSchema.index({ action: 1, createdAt: -1 });
// No TTL index on purpose: audit events are kept for at least 15 years and are never deleted by the database.
auditEventSchema.index({ masterTransactionId: 1, sequence: 1 }, { unique: true, partialFilterExpression: { masterTransactionId: { $type: "string" } } });

// Append-only: the application cannot change or remove an audit event once it is written.
const BLOCKED = ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete", "findOneAndRemove"] as const;
for (const op of BLOCKED) {
  auditEventSchema.pre(op as never, function () {
    throw new Error("audit_events_are_append_only");
  });
}
auditEventSchema.pre("save", function () {
  if (!this.isNew) throw new Error("audit_events_are_append_only");
});

export const AuditEvent =
  models.AuditEvent ?? model<IAuditEvent>("AuditEvent", auditEventSchema);
