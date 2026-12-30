import { Schema, model, models, Types } from "mongoose";

/** Finekarts' own company and bank details for documents, entered by a manager. One record. */
export interface ICompanyBankDetails {
  key: "default";
  bankName?: string;
  bankAddress?: string;
  swift?: string;
  account?: string;
  officer?: string;
  contact?: string;
  address?: string;
  courierAddress?: string;
  telephone?: string;
  email?: string;
  signatoryName?: string;
  signatoryTitle?: string;
  corporationNumber?: string;
  businessNumber?: string;
  federalTaxId?: string;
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
    address: { type: String, trim: true, maxlength: 300 },
    courierAddress: { type: String, trim: true, maxlength: 300 },
    telephone: { type: String, trim: true, maxlength: 40 },
    email: { type: String, trim: true, maxlength: 120 },
    signatoryName: { type: String, trim: true, maxlength: 120 },
    signatoryTitle: { type: String, trim: true, maxlength: 120 },
    corporationNumber: { type: String, trim: true, maxlength: 40 },
    businessNumber: { type: String, trim: true, maxlength: 40 },
    federalTaxId: { type: String, trim: true, maxlength: 40 },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

export const CompanyBankDetails = models.CompanyBankDetails ?? model<ICompanyBankDetails>("CompanyBankDetails", companyBankDetailsSchema);
