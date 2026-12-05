import { Schema, model, models, Types } from "mongoose";
import type { LeanDoc } from "./shared";

export interface ITrackingReference {
  shipmentLotId: Types.ObjectId;
  provider: string;
  referenceType: string;
  trackingNumber: string;
  carrier?: string;
  /** HS code and company name as printed on the Bill of Lading. */
  hsCode?: string;
  /** Every earlier HS code of this reference. Tracking follows the number, so a changed HS code never stops it. */
  hsCodeHistory?: { hsCode: string; changedAt: Date; changedByUserId?: Types.ObjectId; reason?: string }[];
  companyName?: string;
  /** The Bill of Lading document that started the tracking, when it was started from an upload. */
  startedFromDocumentId?: Types.ObjectId;
  /** Set when the BL was switched: the number that replaced this one, when and why. The old number stays as history. */
  supersededByReferenceId?: Types.ObjectId;
  supersededAt?: Date;
  supersedeReason?: string;
  dataSource: string;
  active: boolean;
  lastSynchronizedAt?: Date;
  providerResourceIds?: {
    trackingRequestId?: string;
    shipmentId?: string;
    containerId?: string;
    trackerId?: string;
  };
  createdByUserId: Types.ObjectId;
}

export type TrackingReferenceLean = LeanDoc<ITrackingReference>;

const trackingReferenceSchema = new Schema<ITrackingReference>(
  {
    shipmentLotId: { type: Schema.Types.ObjectId, ref: "ShipmentLot", required: true },
    provider: { type: String, required: true },
    referenceType: { type: String, required: true },
    trackingNumber: { type: String, required: true },
    carrier: { type: String },
    hsCode: { type: String, trim: true },
    hsCodeHistory: [
      {
        _id: false,
        hsCode: { type: String, required: true },
        changedAt: { type: Date, required: true },
        changedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
        reason: { type: String },
      },
    ],
    startedFromDocumentId: { type: Schema.Types.ObjectId, ref: "Document" },
    companyName: { type: String, trim: true },
    supersededByReferenceId: { type: Schema.Types.ObjectId, ref: "TrackingReference" },
    supersededAt: { type: Date },
    supersedeReason: { type: String },
    dataSource: { type: String, default: "manual" },
    active: { type: Boolean, default: true },
    lastSynchronizedAt: { type: Date },
    providerResourceIds: {
      trackingRequestId: { type: String },
      shipmentId: { type: String },
      containerId: { type: String },
      trackerId: { type: String },
    },
    createdByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

trackingReferenceSchema.index({ shipmentLotId: 1 });
trackingReferenceSchema.index({ trackingNumber: 1 });
trackingReferenceSchema.index({ hsCode: 1 });

export const TrackingReference =
  models.TrackingReference ?? model<ITrackingReference>("TrackingReference", trackingReferenceSchema);
