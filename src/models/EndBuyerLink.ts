import { Schema, model, models, Types } from "mongoose";
import type { LeanDoc } from "./shared";

/**
 * A temporary link an agent sends to the end buyer so the end buyer can complete their part of a document
 * without an account. It expires after 72 hours. Only the hash of the token is stored.
 */
export interface IEndBuyerLink {
  tokenHash: string;
  transactionId: Types.ObjectId;
  documentId: Types.ObjectId;
  /** The account whose details the end buyer fills (the end buyer's own waiting account). */
  organizationId: Types.ObjectId;
  agentOrganizationId: Types.ObjectId;
  createdByUserId: Types.ObjectId;
  /** fill = complete the red parts; sign = sign the PSA and attach the passport copy. */
  purpose?: "fill" | "sign";
  expiresAt: Date;
  submittedAt?: Date;
  revokedAt?: Date;
  /** How many times the link was opened, and when last. */
  openCount?: number;
  lastOpenedAt?: Date;
}

export type EndBuyerLinkLean = LeanDoc<IEndBuyerLink>;

const schema = new Schema<IEndBuyerLink>(
  {
    tokenHash: { type: String, required: true, unique: true },
    transactionId: { type: Schema.Types.ObjectId, ref: "Transaction", required: true, index: true },
    documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    agentOrganizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    createdByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    purpose: { type: String, enum: ["fill", "sign"], default: "fill" },
    expiresAt: { type: Date, required: true },
    submittedAt: { type: Date },
    revokedAt: { type: Date },
    openCount: { type: Number, default: 0 },
    lastOpenedAt: { type: Date },
  },
  { timestamps: true },
);

export const EndBuyerLink = models.EndBuyerLink ?? model<IEndBuyerLink>("EndBuyerLink", schema);
