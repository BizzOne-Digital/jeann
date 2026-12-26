import { Schema, model, models, Types } from "mongoose";

/** A private note that only managers (users:write) can read or edit. Never shown in any portal and never part of the terms. */
export interface IManagerNote {
  key: "agent_guidance";
  body: string;
  updatedByUserId?: Types.ObjectId;
}

const managerNoteSchema = new Schema<IManagerNote>(
  {
    key: { type: String, enum: ["agent_guidance"], required: true, unique: true },
    body: { type: String, default: "", maxlength: 20000 },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

export const ManagerNote = models.ManagerNote ?? model<IManagerNote>("ManagerNote", managerNoteSchema);
