import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { CommissionError, cancelSchedule, markDeliveryEarned, markDeliveryPaid } from "@/lib/commission/service";

export const runtime = "nodejs";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("earned"), sequence: z.number().int().min(1), dischargedMt: z.number().positive() }),
  z.object({ action: z.literal("paid"), sequence: z.number().int().min(1), paymentReference: z.string().trim().min(3).max(120) }),
  z.object({ action: z.literal("cancel"), reason: z.string().trim().min(3).max(500) }),
]);

/** Managers only: record a delivery as earned or paid, or cancel the schedule. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const { id } = await params;
    if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 422 });
    const b = parsed.data;
    if (b.action === "earned") await markDeliveryEarned(id, b.sequence, b.dischargedMt, auth.ctx.userId);
    else if (b.action === "paid") await markDeliveryPaid(id, b.sequence, b.paymentReference, auth.ctx.userId);
    else await cancelSchedule(id, b.reason, auth.ctx.userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CommissionError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}
