import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { exportTrail, resolveMasterId, trailPage, verifyTransactionTrail } from "@/lib/audit/trail";
import { writeAuditEvent } from "@/lib/audit/log";
import { eventTypeOf } from "@/lib/audit/vocabulary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The audit trail of one order. Without options: a page of events (oldest first), opened layer by layer.
 * ?verify=1 checks the hash chain. ?format=csv|json|pdf is the complete export (recorded in the trail itself).
 */
/** Opening the sensitive details is itself recorded, at most once an hour per manager and order. */
async function recordSensitiveView(userId: string, m: { transactionId: string }) {
  const { AuditEvent } = await import("@/models");
  const recent = await AuditEvent.exists({
    action: "audit.sensitive_viewed",
    actorUserId: new Types.ObjectId(userId),
    targetId: new Types.ObjectId(m.transactionId),
    createdAt: { $gt: new Date(Date.now() - 60 * 60 * 1000) },
  });
  if (recent) return;
  await writeAuditEvent({ action: "audit.sensitive_viewed", targetType: "transaction", targetId: m.transactionId, actorUserId: userId, metadata: { transactionId: m.transactionId, what: "audit trail details" } });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    // The audit trail of an order is for managers only (audit:view_summary is held by the CEO and the general manager).
    const auth = await requireApiAuth({ permissions: "audit:view_summary" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const can = (p: string) => auth.ctx.permissions.includes(p as never);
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
      if (!can("audit:verify")) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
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
      if (!can("audit:export")) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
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

    const pageSize = Math.min(Math.max(Number(sp.get("pageSize") ?? 25), 1), 100);
    const wanted = Math.max(Math.floor(Number(sp.get("page") ?? 1)) || 1, 1);
    const sensitive = can("audit:view_sensitive");
    const page = await trailPage(m.masterTransactionId, filters, wanted, pageSize);
    if (sensitive) await recordSensitiveView(auth.ctx.userId, m);
    return NextResponse.json({
      masterTransactionId: m.masterTransactionId,
      total: page.total,
      page: page.page,
      pageSize: page.pageSize,
      totalPages: page.totalPages,
      items: page.items.map((e) => ({
        id: String(e._id),
        sequence: e.sequence,
        occurredAt: e.createdAt,
        actorName: e.actorName ?? null,
        actorRole: e.actorRole ?? null,
        actorUserId: e.actorUserId ? String(e.actorUserId) : null,
        eventType: eventTypeOf(e.action, e.metadata as Record<string, unknown> | undefined),
        action: e.action,
        module: e.module ?? null,
        stage: e.stage ?? null,
        targetType: e.targetType ?? null,
        targetId: e.targetId ? String(e.targetId) : null,
        result: e.result,
        failureReason: sensitive ? e.failureReason ?? null : null,
        reason: sensitive ? e.reason ?? null : null,
        before: sensitive ? e.before ?? null : null,
        after: sensitive ? e.after ?? null : null,
        details: sensitive ? e.metadata ?? null : null,
        previousEventHash: e.previousEventHash ?? null,
        eventHash: e.eventHash ?? null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
