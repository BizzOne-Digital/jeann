import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { CommissionError, createCommissionSchedule, schedulePublicView } from "@/lib/commission/service";
import { BASE_RATE_PER_MT, CAP_PER_MT } from "@/lib/commission/rules";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const runtime = "nodejs";

const oid = (v: string) => Types.ObjectId.isValid(v);

/** Managers only: schedules, and the agent and broker accounts a schedule can be issued to. */
export async function GET() {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    await tryConnectMongo();
    const { CommissionSchedule, Organization } = await import("@/models");
    const [schedules, orgs] = await Promise.all([
      CommissionSchedule.find().sort({ createdAt: -1 }).limit(200).lean(),
      Organization.find({ type: { $in: ["agent", "broker"] } }).select("legalName type agentNumber").sort({ legalName: 1 }).limit(500).lean(),
    ]);
    const nameOf = new Map(orgs.map((o) => [String(o._id), o.legalName]));
    return NextResponse.json({
      rules: { base: BASE_RATE_PER_MT, cap: CAP_PER_MT },
      organizations: orgs.map((o) => ({ id: String(o._id), name: o.legalName, type: o.type, agentNumber: o.agentNumber ?? "" })),
      schedules: schedules.map((s) => ({ ...schedulePublicView(s), organizationName: nameOf.get(String(s.intermediaryOrganizationId)) ?? "", kind: s.intermediaryKind })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const createSchema = z.object({
  organizationId: z.string().refine(oid, "Choose an agent or broker."),
  transactionId: z.string().refine(oid, "Invalid order.").optional().or(z.literal("")),
  contractReference: z.string().trim().max(120).optional(),
  commodity: z.string().trim().min(2).max(200),
  totalMt: z.number().positive().max(100000000),
  ratePerMt: z.number(),
  currency: z.enum(["USD", "CAD"]),
  deliveries: z.array(z.object({ plannedMt: z.number().positive(), plannedDate: z.string().optional() })).min(1).max(120),
  notes: z.string().trim().max(2000).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid schedule." }, { status: 422 });
    const schedule = await createCommissionSchedule({ ...parsed.data, transactionId: parsed.data.transactionId || undefined }, auth.ctx.userId);
    return NextResponse.json({ ok: true, reference: schedule.reference, id: String(schedule._id) });
  } catch (error) {
    if (error instanceof CommissionError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}
