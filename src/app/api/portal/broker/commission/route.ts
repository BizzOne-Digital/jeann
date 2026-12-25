import { NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { schedulePublicView } from "@/lib/commission/service";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const runtime = "nodejs";

/** The commission schedules issued to this broker's own organization. */
export async function GET() {
  try {
    const auth = await requireApiAuth({ permissions: "broker:access" });
    if ("error" in auth) return auth.error;
    const m = auth.ctx.memberships.find((x) => x.status === "active" && x.roles.some((r) => r === "broker_org_admin" || r === "broker_member"));
    if (!m) return NextResponse.json({ error: "No broker organization." }, { status: 403 });
    await tryConnectMongo();
    const { CommissionSchedule } = await import("@/models");
    const items = await CommissionSchedule.find({ intermediaryOrganizationId: m.organizationId, intermediaryKind: "broker" }).sort({ createdAt: -1 }).limit(200).lean();
    return NextResponse.json({ items: items.map(schedulePublicView) });
  } catch (error) {
    return handleApiError(error);
  }
}
