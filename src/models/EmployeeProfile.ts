import { Schema, model, models, Types } from "mongoose";

export const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract"] as const;
export const HR_DOCUMENT_CATEGORIES = ["identification", "contract", "offer_letter", "tax_and_payroll", "certificate", "other"] as const;

export interface IEmployeeHrDocument {
  _id?: Types.ObjectId;
  title: string;
  category: (typeof HR_DOCUMENT_CATEGORIES)[number];
  storageKey: string;
  filename: string;
  mimeType: string;
  size: number;
  uploadedByUserId: Types.ObjectId;
  uploadedAt: Date;
}

/** HR record of one Finekarts staff member. Managers only. Files are in private encrypted storage. */
export interface IEmployeeProfile {
  userId: Types.ObjectId;
  jobTitle?: string;
  department?: string;
  reportsToUserId?: Types.ObjectId;
  employmentType?: (typeof EMPLOYMENT_TYPES)[number];
  startDate?: string;
  managerNotes?: string;
  documents: IEmployeeHrDocument[];
}

const hrDocumentSchema = new Schema<IEmployeeHrDocument>({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  category: { type: String, enum: HR_DOCUMENT_CATEGORIES, default: "other" },
  storageKey: { type: String, required: true },
  filename: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  uploadedByUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  uploadedAt: { type: Date, default: Date.now },
});

const employeeProfileSchema = new Schema<IEmployeeProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    jobTitle: { type: String, trim: true, maxlength: 120 },
    department: { type: String, trim: true, maxlength: 120 },
    reportsToUserId: { type: Schema.Types.ObjectId, ref: "User" },
    employmentType: { type: String, enum: EMPLOYMENT_TYPES },
    startDate: { type: String, trim: true, maxlength: 20 },
    managerNotes: { type: String, maxlength: 5000 },
    documents: { type: [hrDocumentSchema], default: [] },
  },
  { timestamps: true },
);

export const EmployeeProfile = models.EmployeeProfile ?? model<IEmployeeProfile>("EmployeeProfile", employeeProfileSchema);
