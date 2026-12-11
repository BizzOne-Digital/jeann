import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { loadAgentOrder } from "@/lib/portal/agent-orders";
import { runAccountForm } from "@/lib/documents/account-form-service";
import { writeAuditEvent } from "@/lib/audit/log";
import { notifyAdmins } from "@/lib/notifications/service";

export const runtime = "nodejs";

async function context(userId: string, id: string, docId: string) {
  const { tx } = await loadAgentOrder(userId, id);
  if (!Types.ObjectId.isValid(docId)) return null;
  const { Document } = await import("@/models");
  const doc = await Document.findOne({ _id: docId, transactionId: tx._id, deletedAt: null, buyerVisible: true, internalOnly: { $ne: true } }).lean();
  return doc ? { tx, doc } : null;
}

/**
 * The agent fills the form for the end buyer only when authorized in writing to act for them. That is stated by the
 * agent on every submission and recorded; otherwise the agent sends the end buyer a link instead.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "agent:access" });
    if ("error" in auth) return auth.error;
    const { id, docId } = await params;
    const ctx = await context(auth.ctx.userId, id, docId);
    if (!ctx) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    const r = await runAccountForm({ documentId: docId, organizationId: String(ctx.tx.organizationId), kind: "buyer", title: ctx.doc.title, method: "GET" });
    return NextResponse.json(r.json, { status: r.status });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "agent:access" });
    if ("error" in auth) return auth.error;
    const { id, docId } = await params;
    const ctx = await context(auth.ctx.userId, id, docId);
    if (!ctx) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    if (ctx.doc.workflowStatus === "signed") {
      return NextResponse.json({ error: "This document has been signed by the end buyer. You can view it but not change it." }, { status: 409 });
    }
    const body = (await request.json().catch(() => ({}))) as { action?: string; values?: Record<string, unknown>; authorized?: boolean };
    if (body.action === "submit" && body.authorized !== true) {
      return NextResponse.json({ error: "To fill this in for the end buyer you must confirm that you are authorized in writing to act on their behalf. Otherwise send the end buyer a link." }, { status: 422 });
    }
    const r = await runAccountForm({
      documentId: docId,
      organizationId: String(ctx.tx.organizationId),
      kind: "buyer",
      title: ctx.doc.title,
      method: "POST",
      body,
      onSubmitted: async (form) => {
        await writeAuditEvent({
          action: "document.form_submitted_by_agent",
          targetType: "document",
          targetId: docId,
          actorUserId: auth.ctx.userId,
          result: "success",
          metadata: { transactionId: id, authorizedInWriting: true, fields: form.fields.map((f) => f.key) },
        });
        await notifyAdmins({
          type: "document_form_submitted",
          title: `Order ${ctx.tx.transactionNumber}: the agent completed the form for ${ctx.doc.title}`,
          body: "The agent confirmed they are authorized in writing to act for the end buyer.",
          href: `/admin/transactions/${id}`,
        });
      },
    });
    return NextResponse.json(r.json, { status: r.status });
  } catch (error) {
    return handleApiError(error);
  }
}
