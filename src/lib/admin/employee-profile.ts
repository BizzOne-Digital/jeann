import { Types } from "mongoose";

/** The staff member (internal organization) behind a user id, or null. */
export async function loadInternalEmployee(userId: string) {
  if (!Types.ObjectId.isValid(userId)) return null;
  const { Organization, OrganizationMembership, User } = await import("@/models");
  const orgs = await Organization.find({ type: "internal", deletedAt: null }).select("_id").lean();
  const membership = await OrganizationMembership.findOne({
    userId: new Types.ObjectId(userId),
    organizationId: { $in: orgs.map((o) => o._id) },
    deletedAt: null,
  }).lean();
  if (!membership) return null;
  const user = await User.findOne({ _id: userId, deletedAt: null }).lean();
  if (!user) return null;
  return { membership, user };
}

/** The latest career application of this person: by the account they applied with, or by the same email. */
export async function findCareerApplication(userId: string, email: string) {
  const { CareerApplication } = await import("@/models");
  return CareerApplication.findOne({
    $or: [{ applicantUserId: new Types.ObjectId(userId) }, { email: email.toLowerCase() }],
  })
    .sort({ createdAt: -1 })
    .lean();
}
