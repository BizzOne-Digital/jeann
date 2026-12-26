import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { formatRoleLabels } from "@/lib/admin/employee-serializer";
import { findCareerApplication, loadInternalEmployee } from "@/lib/admin/employee-profile";
import { EMPLOYMENT_TYPES } from "@/models/EmployeeProfile";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ userId: string }> };

/** Staff profile: role, position, application and HR documents. Managers only (users:write). */
export async function GET(_request: NextRequest, context: Ctx) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const { userId } = await context.params;
    await tryConnectMongo();
    const target = await loadInternalEmployee(userId);
    if (!target) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    const { EmployeeProfile, User, OrganizationMembership, Organization } = await import("@/models");
    const profile = await EmployeeProfile.findOne({ userId: target.user._id }).lean();
    const application = await findCareerApplication(userId, target.user.email);

    const orgs = await Organization.find({ type: "internal", deletedAt: null }).select("_id").lean();
    const members = await OrganizationMembership.find({ organizationId: { $in: orgs.map((o) => o._id) }, deletedAt: null }).select("userId").lean();
    const people = await User.find({ _id: { $in: members.map((m) => m.userId) }, deletedAt: null }).select("name").lean();

    await writeAuditEvent({ action: "employee_profile.viewed", targetType: "employee", targetId: userId, actorUserId: auth.ctx.userId, result: "success" });
    return NextResponse.json({
      user: { id: userId, name: target.user.name, email: target.user.email, status: target.user.status, lastLoginAt: target.user.lastLoginAt ?? null },
      roles: target.membership.roles,
      roleLabels: formatRoleLabels(target.membership.roles),
      profile: {
        jobTitle: profile?.jobTitle ?? "",
        department: profile?.department ?? "",
        reportsToUserId: profile?.reportsToUserId ? String(profile.reportsToUserId) : "",
        employmentType: profile?.employmentType ?? "",
        startDate: profile?.startDate ?? "",
        managerNotes: profile?.managerNotes ?? "",
      },
      people: people.filter((p) => String(p._id) !== userId).map((p) => ({ id: String(p._id), name: p.name })),
      application: application
        ? {
            reference: application.reference,
            position: application.position,
            submittedAt: (application as { createdAt?: Date }).createdAt ?? null,
            status: application.status,
            fullName: application.fullName,
            email: application.email,
            phone: application.phone,
            location: application.location ?? "",
            questionnaire: application.questionnaire,
            dossierFilename: application.resumeFilename,
          }
        : null,
      documents: (profile?.documents ?? []).map((d: { _id: Types.ObjectId; title: string; category: string; filename: string; size: number; uploadedAt: Date }) => ({
        id: String(d._id),
        title: d.title,
        category: d.category,
        filename: d.filename,
        size: d.size,
        uploadedAt: d.uploadedAt,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const schema = z.object({
  jobTitle: z.string().trim().max(120),
  department: z.string().trim().max(120),
  reportsToUserId: z.string().trim().max(40),
  employmentType: z.enum([...EMPLOYMENT_TYPES, ""]),
  startDate: z.string().trim().max(20),
  managerNotes: z.string().max(5000),
});

export async function PUT(request: NextRequest, context: Ctx) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const { userId } = await context.params;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Please check the profile details." }, { status: 422 });
    await tryConnectMongo();
    const target = await loadInternalEmployee(userId);
    if (!target) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    const d = parsed.data;
    if (d.reportsToUserId) {
      if (d.reportsToUserId === userId) return NextResponse.json({ error: "An employee cannot report to themselves." }, { status: 422 });
      if (!(await loadInternalEmployee(d.reportsToUserId))) return NextResponse.json({ error: "The manager must be a Finekarts employee." }, { status: 422 });
    }
    const { EmployeeProfile } = await import("@/models");
    const set: Record<string, unknown> = { jobTitle: d.jobTitle, department: d.department, startDate: d.startDate, managerNotes: d.managerNotes };
    const unset: Record<string, ""> = {};
    if (d.employmentType) set.employmentType = d.employmentType; else unset.employmentType = "";
    if (d.reportsToUserId) set.reportsToUserId = new Types.ObjectId(d.reportsToUserId); else unset.reportsToUserId = "";
    await EmployeeProfile.updateOne({ userId: target.user._id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { upsert: true });
    await writeAuditEvent({ action: "employee_profile.updated", targetType: "employee", targetId: userId, actorUserId: auth.ctx.userId, result: "success" });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
