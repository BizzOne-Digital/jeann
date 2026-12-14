import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { resolveMasterId } from "@/lib/audit/trail";
import { writeAuditEvent } from "@/lib/audit/log";

export const runtime = "nodejs";

const schema = z.object({
  eventId: z.string().regex(/^[a-f0-9]{24}$/i),
  field: z.string().trim().min(1).max(100),
  oldValue: z.string().trim().max(500),
  correctedValue: z.string().trim().max(500),
  reason: z.string().trim().min(8).max(1000),
});

/**
 * An audit event is never edited. If it holds wrong business information, a manager records a correction: a new event
 * that names the wrong event, the old and corrected values, the reason and who approved it. Both events stay.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: ["audit:view_sensitive", "settings:manage"] });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id } = await params;
    const m = await resolveMasterId(id);
    if (!m) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const parsed = schema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Give the event, the field, the old and corrected values, and a written reason (at least 8 characters)." }, { status: 422 });
    const { AuditEvent } = await import("@/models");
    const wrong = await AuditEvent.findOne({ _id: new Types.ObjectId(parsed.data.eventId), masterTransactionId: m.masterTransactionId }).select("sequence action").lean();
    if (!wrong) return NextResponse.json({ error: "That event does not belong to this order." }, { status: 404 });
    const eventId = await writeAuditEvent({
      action: "audit.correction_recorded",
      targetType: "transaction",
      targetId: m.transactionId,
      actorUserId: auth.ctx.userId,
      reason: parsed.data.reason,
      before: { [parsed.data.field]: parsed.data.oldValue },
      after: { [parsed.data.field]: parsed.data.correctedValue },
      metadata: {
        transactionId: m.transactionId,
        correctsEventId: parsed.data.eventId,
        correctsSequence: wrong.sequence,
        correctsAction: wrong.action,
        field: parsed.data.field,
        approvedByUserId: auth.ctx.userId,
      },
    });
    return NextResponse.json({ ok: true, eventId });
  } catch (error) {
    return handleApiError(error);
  }
}
