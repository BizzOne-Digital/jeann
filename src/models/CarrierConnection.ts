import { Schema, model, models } from "mongoose";

/**
 * One row per logistics company the admin has set up. The built-in list of companies lives in code
 * (src/lib/carriers/registry.ts); this row only holds the admin's choices. Credentials are NEVER stored here:
 * they belong in the server's secure environment settings.
 */
export type CarrierConnectionStatus = "not_connected" | "test" | "sandbox" | "live" | "disabled";
export type CarrierAccountOwner = "finekarts" | "shipper";

export interface ICarrierConnection {
  key: string;
  /** Only for a company the admin added by hand. Built-in companies take the name from the registry. */
  name?: string;
  custom: boolean;
  status: CarrierConnectionStatus;
  /** Whose carrier account and contract bookings are made under by default. */
  accountOwner: CarrierAccountOwner;
  notes?: string;
  updatedByUserId?: Schema.Types.ObjectId;
}

const carrierConnectionSchema = new Schema<ICarrierConnection>(
  {
    key: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, trim: true },
    custom: { type: Boolean, default: false },
    status: { type: String, enum: ["not_connected", "test", "sandbox", "live", "disabled"], default: "not_connected" },
    accountOwner: { type: String, enum: ["finekarts", "shipper"], default: "finekarts" },
    notes: { type: String, trim: true, maxlength: 1000 },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

export const CarrierConnection =
  models.CarrierConnection ?? model<ICarrierConnection>("CarrierConnection", carrierConnectionSchema);
