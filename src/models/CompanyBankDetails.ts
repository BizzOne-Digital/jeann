import { Schema, model, models, Types } from "mongoose";

/** Finekarts' own bank details, entered once by a manager and used on every buyer-order document where Finekarts is the seller. One record. */
export interface ICompanyBankDetails {
  key: "default";
  bankName?: string;
  bankAddress?: string;
  swift?: string;
  account?: string;
  officer?: string;
  contact?: string;
  updatedByUserId?: Types.ObjectId;
}

const companyBankDetailsSchema = new Schema<ICompanyBankDetails>(
  {
    key: { type: String, enum: ["default"], default: "default", unique: true },
    bankName: { type: String, trim: true, maxlength: 200 },
    bankAddress: { type: String, trim: true, maxlength: 300 },
    swift: { type: String, trim: true, maxlength: 11 },
    account: { type: String, trim: true, maxlength: 80 },
    officer: { type: String, trim: true, maxlength: 120 },
    contact: { type: String, trim: true, maxlength: 200 },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

export const CompanyBankDetails = models.CompanyBankDetails ?? model<ICompanyBankDetails>("CompanyBankDetails", companyBankDetailsSchema);
