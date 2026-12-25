import { Schema, model, models, Types } from "mongoose";
import type { LeanDoc } from "./shared";

export type CommissionDeliveryStatus = "scheduled" | "earned" | "paid" | "cancelled";

export interface ICommissionDelivery {
  sequence: number;
  plannedDate?: Date;
  plannedMt: number;
  dischargedMt?: number;
  status: CommissionDeliveryStatus;
  amount?: number;
  earnedAt?: Date;
  paidAt?: Date;
  paymentReference?: string;
}

/**
 * Commission Schedule: issued by Finekarts for one agent or broker and one contract. The rate is per metric ton, never above the
 * cap, in the currency of the contract. Each delivery is its own payment (clause 6D / 15 of the agreements).
 */
export interface ICommissionSchedule {
  reference: string;
  intermediaryOrganizationId: Types.ObjectId;
  intermediaryKind: "agent" | "broker";
  transactionId?: Types.ObjectId;
  contractReference?: string;
  commodity: string;
  totalMt: number;
  ratePerMt: number;
  currency: "USD" | "CAD";
  deliveries: ICommissionDelivery[];
  status: "active" | "cancelled";
  notes?: string;
  createdByUserId: Types.ObjectId;
}

export type CommissionScheduleLean = LeanDoc<ICommissionSchedule>;

const deliverySchema = new Schema<ICommissionDelivery>(
  {
    sequence: { type: Number, required: true, min: 1 },
    plannedDate: { type: Date },
    plannedMt: { type: Number, required: true, min: 0 },
    dischargedMt: { type: Number, min: 0 },
    status: { type: String, enum: ["scheduled", "earned", "paid", "cancelled"], default: "scheduled" },
    amount: { type: Number, min: 0 },
    earnedAt: { type: Date },
    paidAt: { type: Date },
    paymentReference: { type: String, trim: true },
  },
  { _id: false },
);

const commissionScheduleSchema = new Schema<ICommissionSchedule>(
  {
    reference: { type: String, required: true, unique: true },
    intermediaryOrganizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    intermediaryKind: { type: String, enum: ["agent", "broker"], required: true },
    transactionId: { type: Schema.Types.ObjectId, ref: "Transaction", index: true },
    contractReference: { type: String, trim: true },
    commodity: { type: String, required: true, trim: true },
    totalMt: { type: Number, required: true, min: 0 },
    ratePerMt: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ["USD", "CAD"], required: true },
    deliveries: { type: [deliverySchema], default: [] },
    status: { type: String, enum: ["active", "cancelled"], default: "active" },
    notes: { type: String, trim: true },
    createdByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export const CommissionSchedule =
  models.CommissionSchedule ?? model<ICommissionSchedule>("CommissionSchedule", commissionScheduleSchema);
