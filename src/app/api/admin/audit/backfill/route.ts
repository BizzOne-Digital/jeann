import { NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { backfillAuditChains } from "@/lib/audit/trail";
import { writeAuditEvent } from "@/lib/audit/log";

export const runtime = "nodejs";

/** Admin: puts audit events written before the chain existed into their order's chain. Safe to run again. */
export async function POST() {
  try {
    const auth = await requireApiAuth({ permissions: "settings:manage" });
    if ("error" in auth) return auth.error;
    const r = await backfillAuditChains();
    await writeAuditEvent({ action: "audit.backfill_run", targetType: "audit", actorUserId: auth.ctx.userId, metadata: r });
    return NextResponse.json({ ok: true, ...r });
  } catch (error) {
    return handleApiError(error);
  }
}
