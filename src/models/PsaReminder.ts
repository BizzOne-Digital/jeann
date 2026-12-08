import { Schema, model, models, Types } from "mongoose";
import type { LeanDoc } from "./shared";

/**
 * After the PSA is issued to the buyer, the buyer has 48 hours to return it signed and stamped with the
 * identification. One reminder goes out after 24 hours if it is still open. Nothing is sent once it is done.
 */
export interface IPsaReminder {
  transactionId: Types.ObjectId;
  documentId: Types.ObjectId;
  issuedAt: Date;
  remindAt: Date;
  dueAt: Date;
  reminderSentAt?: Date;
  overdueNoticeSentAt?: Date;
  completedAt?: Date;
  /** An amendment was requested before signing: the clock stops until the amended PSA is sent again. */
  pausedAt?: Date;
  /** Which party holds the PSA: the buyer (stage 1) or the supplier (stage 2). */
  party?: "buyer" | "supplier";
  /** Who the reminder went to: the agent of the deal, or the buyer's own users. */
  sentTo?: "agent" | "buyer" | "supplier";
  noRecipient?: boolean;
}

export type PsaReminderLean = LeanDoc<IPsaReminder>;

const schema = new Schema<IPsaReminder>(
  {
    transactionId: { type: Schema.Types.ObjectId, ref: "Transaction", required: true, index: true },
    documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true, unique: true },
    issuedAt: { type: Date, required: true },
    remindAt: { type: Date, required: true },
    dueAt: { type: Date, required: true },
    reminderSentAt: { type: Date },
    overdueNoticeSentAt: { type: Date },
    completedAt: { type: Date },
    pausedAt: { type: Date },
    party: { type: String, enum: ["buyer", "supplier"] },
    sentTo: { type: String, enum: ["agent", "buyer", "supplier"] },
    noRecipient: { type: Boolean },
  },
  { timestamps: true },
);

export const PsaReminder = models.PsaReminder ?? model<IPsaReminder>("PsaReminder", schema);
