import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { overrideStep } from "@/lib/transactions/step-service";

export const runtime = "nodejs";

const schema = z.object({
  action: z.enum(["open", "skip", "reopen"]),
  reason: z.string().trim().min(8).max(1000),
});

/**
 * Manager control of the workflow: open a step out of order, skip a step, or reopen a finished one. A written reason is
 * required and the change is written to the audit trail. Only managers (settings:manage) may do it.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; stepKey: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "settings:manage" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id, stepKey } = await params;
    const parsed = schema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Choose open, skip or reopen and give a written reason (at least 8 characters)." }, { status: 422 });
    const result = await overrideStep({ transactionId: id, stepKey, action: parsed.data.action, reason: parsed.data.reason, actorUserId: auth.ctx.userId });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return handleApiError(error);
  }
}
