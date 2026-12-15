import { Schema, model, models, Types } from "mongoose";
import type { LeanDoc } from "./shared";

/**
 * A warning or notice shown in the portals whose wording Finekarts edits in the admin (client, 2026-12-01). When there is no
 * row for a key, the portal shows the built-in default text.
 */
export interface IPortalNotice {
  key: string;
  text: string;
  updatedByUserId?: Types.ObjectId;
}

export type PortalNoticeLean = LeanDoc<IPortalNotice>;

const portalNoticeSchema = new Schema<IPortalNotice>(
  {
    key: { type: String, required: true, unique: true, trim: true },
    text: { type: String, required: true, trim: true, maxlength: 4000 },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

export const PortalNotice = models.PortalNotice ?? model<IPortalNotice>("PortalNotice", portalNoticeSchema);
