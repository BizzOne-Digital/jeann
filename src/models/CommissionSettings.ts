import { Schema, model, models, Types } from "mongoose";

/** The commission base rate and cap (per metric ton) that managers set. One record. Schedules already issued keep their rate. */
export interface ICommissionSettings {
  key: "default";
  baseRatePerMt: number;
  capPerMt: number;
  updatedByUserId?: Types.ObjectId;
}

const commissionSettingsSchema = new Schema<ICommissionSettings>(
  {
    key: { type: String, enum: ["default"], default: "default", unique: true },
    baseRatePerMt: { type: Number, required: true, min: 0 },
    capPerMt: { type: Number, required: true, min: 0 },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

export const CommissionSettings =
  models.CommissionSettings ?? model<ICommissionSettings>("CommissionSettings", commissionSettingsSchema);
