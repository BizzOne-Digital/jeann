import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { exportTrail, resolveMasterId, trailPage, verifyTransactionTrail } from "@/lib/audit/trail";
import { writeAuditEvent } from "@/lib/audit/log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The audit trail of one order. Without options: a page of events (oldest first), opened layer by layer.
 * ?verify=1 checks the hash chain. ?format=csv|json|pdf is the complete export (recorded in the trail itself).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "audit:read" });
    if ("error" in auth) return auth.error;
    const { id } = await params;
    const m = await resolveMasterId(id);
    if (!m) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const sp = request.nextUrl.searchParams;
    const filters = {
      action: sp.get("action") || undefined,
      module: sp.get("module") || undefined,
      stage: sp.get("stage") || undefined,
      actorUserId: sp.get("actorUserId") || undefined,
      dateFrom: sp.get("dateFrom") || undefined,
      dateTo: sp.get("dateTo") || undefined,
      result: sp.get("result") || undefined,
    };

    if (sp.get("verify")) {
      const r = await verifyTransactionTrail(m.masterTransactionId);
      await writeAuditEvent({
        action: "audit.integrity_check_completed",
        targetType: "transaction",
        targetId: m.transactionId,
        actorUserId: auth.ctx.userId,
        result: r.ok ? "success" : "failure",
        failureReason: r.ok ? undefined : `${r.problems.length} problem(s)`,
        metadata: { transactionId: m.transactionId, checked: r.checked, problems: r.problems.slice(0, 20) },
      });
      return NextResponse.json(r);
    }

    const format = sp.get("format");
    if (format === "csv" || format === "json" || format === "pdf") {
      if (!auth.ctx.isInternal && !auth.ctx.permissions.includes("exports:run")) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      const out = await exportTrail(m.masterTransactionId, filters, format);
      await writeAuditEvent({
        action: "audit.export_generated",
        targetType: "transaction",
        targetId: m.transactionId,
        actorUserId: auth.ctx.userId,
        metadata: { transactionId: m.transactionId, format, rows: out.rows, sha256: out.sha256, filters },
      });
      return new NextResponse(typeof out.body === "string" ? out.body : new Uint8Array(out.body), {
        headers: {
          "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : format === "pdf" ? "application/pdf" : "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${m.masterTransactionId}-audit-trail.${format}"`,
          "X-Content-SHA256": out.sha256,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const limit = Math.min(Math.max(Number(sp.get("limit") ?? 50), 1), 200);
    const after = Math.max(Number(sp.get("after") ?? 0), 0);
    const page = await trailPage(m.masterTransactionId, filters, after, limit);
    return NextResponse.json({
      masterTransactionId: m.masterTransactionId,
      total: page.total,
      nextAfter: page.nextAfter,
      items: page.items.map((e) => ({
        id: String(e._id),
        sequence: e.sequence,
        occurredAt: e.createdAt,
        actorName: e.actorName ?? null,
        actorRole: e.actorRole ?? null,
        actorUserId: e.actorUserId ? String(e.actorUserId) : null,
        action: e.action,
        module: e.module ?? null,
        stage: e.stage ?? null,
        targetType: e.targetType ?? null,
        targetId: e.targetId ? String(e.targetId) : null,
        result: e.result,
        failureReason: e.failureReason ?? null,
        reason: e.reason ?? null,
        before: e.before ?? null,
        after: e.after ?? null,
        details: e.metadata ?? null,
        previousEventHash: e.previousEventHash ?? null,
        eventHash: e.eventHash ?? null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
