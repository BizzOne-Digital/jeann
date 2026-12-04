import { Schema, model, models, Types } from "mongoose";
import type { LeanDoc } from "./shared";

/**
 * Evidence of one tracking check: who looked, when, and exactly what the tracking showed.
 * Records are only ever added. Each record carries the hash of the one before it for the same shipment,
 * so a record that is changed or removed afterwards breaks the chain and can be proven.
 */
export interface ITrackingCheck {
  shipmentLotId: Types.ObjectId;
  transactionId?: Types.ObjectId;
  /** The account that made the check (its own side only is ever shown to the other party). */
  organizationId?: Types.ObjectId;
  checkedByUserId: Types.ObjectId;
  viewerSide: "internal" | "buyer" | "supplier";
  trigger: "opened" | "refresh";
  trackingNumber?: string;
  hsCode?: string;
  provider?: string;
  carrier?: string;
  /** What the tracking showed at that moment. */
  status?: string;
  lastLocation?: string;
  lastEventAt?: Date;
  eta?: Date;
  eventCount: number;
  liveData: boolean;
  snapshot: Record<string, unknown>;
  prevHash: string;
  hash: string;
  checkedAt: Date;
}

export type TrackingCheckLean = LeanDoc<ITrackingCheck>;

const schema = new Schema<ITrackingCheck>(
  {
    shipmentLotId: { type: Schema.Types.ObjectId, ref: "ShipmentLot", required: true, index: true },
    transactionId: { type: Schema.Types.ObjectId, ref: "Transaction", index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization" },
    checkedByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    viewerSide: { type: String, enum: ["internal", "buyer", "supplier"], required: true },
    trigger: { type: String, enum: ["opened", "refresh"], required: true },
    trackingNumber: { type: String },
    hsCode: { type: String },
    provider: { type: String },
    carrier: { type: String },
    status: { type: String },
    lastLocation: { type: String },
    lastEventAt: { type: Date },
    eta: { type: Date },
    eventCount: { type: Number, default: 0 },
    liveData: { type: Boolean, default: false },
    snapshot: { type: Schema.Types.Mixed, default: {} },
    prevHash: { type: String, default: "" },
    hash: { type: String, required: true },
    checkedAt: { type: Date, required: true, default: () => new Date() },
  },
  { timestamps: false },
);

// Evidence is never changed or removed.
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"] as const) {
  schema.pre(op, function () {
    throw new Error("tracking_evidence_is_append_only");
  });
}

export const TrackingCheck = models.TrackingCheck ?? model<ITrackingCheck>("TrackingCheck", schema);
