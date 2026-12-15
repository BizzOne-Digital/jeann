import { Schema, model, models, Types } from "mongoose";
import type { LeanDoc } from "./shared";

/**
 * The services a transaction uses and what each costs (the client's fee schedule, v4). One document per transaction.
 * Only what the transaction changed is stored; every other value comes from the schedule. Staff only.
 */
export interface ITransactionCostSchedule {
  transactionId: Types.ObjectId;
  organizationId: Types.ObjectId;
  logisticsController: "supplier" | "own" | "none";
  productPricePerMt?: number;
  containers: number;
  payloadPerContainer: number;
  numberOfTransactions: number;
  lines: { code: string; selected?: boolean; unitFee?: number; qty?: number }[];
  updatedByUserId?: Types.ObjectId;
}

export type TransactionCostScheduleLean = LeanDoc<ITransactionCostSchedule>;

const schema = new Schema<ITransactionCostSchedule>(
  {
    transactionId: { type: Schema.Types.ObjectId, ref: "Transaction", required: true, unique: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true },
    logisticsController: { type: String, enum: ["supplier", "own", "none"], default: "supplier" },
    productPricePerMt: { type: Number, min: 0 },
    containers: { type: Number, default: 5, min: 0 },
    payloadPerContainer: { type: Number, default: 21, min: 0 },
    numberOfTransactions: { type: Number, default: 1, min: 1 },
    lines: [
      {
        _id: false,
        code: { type: String, required: true },
        selected: { type: Boolean },
        unitFee: { type: Number, min: 0 },
        qty: { type: Number, min: 0 },
      },
    ],
    updatedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

export const TransactionCostSchedule =
  models.TransactionCostSchedule ?? model<ITransactionCostSchedule>("TransactionCostSchedule", schema);
