import { Schema, model, models, Types } from "mongoose";

export type CarrierBookingStatus = "REQUESTED" | "CONFIRMED" | "UPDATED" | "CANCELLED";

export interface ICarrierBooking {
  transactionId: Types.ObjectId;
  carrierKey: string;
  carrierName: string;
  /** Whose carrier account the booking was made under. */
  accountOwner: "finekarts" | "shipper";
  /** "test" = simulated carrier. No real booking exists at a real company. */
  mode: "test" | "sandbox" | "live";
  /** The carrier's own booking reference (a test reference in test mode). */
  reference: string;
  status: CarrierBookingStatus;
  request: {
    origin: string;
    destination: string;
    containerType: string;
    containers: number;
    cargoDescription?: string;
    readyDate?: Date;
  };
  history: { at: Date; status: CarrierBookingStatus; byUserId?: Types.ObjectId; note?: string }[];
  createdByUserId: Types.ObjectId;
}

const carrierBookingSchema = new Schema<ICarrierBooking>(
  {
    transactionId: { type: Schema.Types.ObjectId, ref: "Transaction", required: true, index: true },
    carrierKey: { type: String, required: true },
    carrierName: { type: String, required: true },
    accountOwner: { type: String, enum: ["finekarts", "shipper"], required: true },
    mode: { type: String, enum: ["test", "sandbox", "live"], required: true },
    reference: { type: String, required: true },
    status: { type: String, enum: ["REQUESTED", "CONFIRMED", "UPDATED", "CANCELLED"], required: true },
    request: {
      origin: { type: String, required: true },
      destination: { type: String, required: true },
      containerType: { type: String, required: true },
      containers: { type: Number, required: true, min: 1 },
      cargoDescription: { type: String },
      readyDate: { type: Date },
    },
    history: [
      {
        _id: false,
        at: { type: Date, required: true },
        status: { type: String, required: true },
        byUserId: { type: Schema.Types.ObjectId, ref: "User" },
        note: { type: String },
      },
    ],
    createdByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export const CarrierBooking = models.CarrierBooking ?? model<ICarrierBooking>("CarrierBooking", carrierBookingSchema);
