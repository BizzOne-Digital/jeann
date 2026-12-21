import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { resolveHolderAccess, organizationUserIds } from "@/lib/documents/holder-access";
import { HolderFormError, listHolderCopies, loadHolderForm, submitHolderForm } from "@/lib/transactions/trade-document-service";
import { notifyAdmins } from "@/lib/notifications/service";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ txId: string; docId: string }> };

async function open(userId: string, txId: string, docId: string) {
  const access = await resolveHolderAccess(userId, txId);
  if (!Types.ObjectId.isValid(docId)) return null;
  const { Document } = await import("@/models");
  const doc = await Document.findOne({ _id: docId, transactionId: access.tx._id, deletedAt: null, buyerVisible: true, internalOnly: { $ne: true } })
    .select("_id title documentType workflowStatus")
    .lean();
  return doc ? { access, doc } : null;
}

/** The whole document, the red parts that are this account's to fill, and every copy this organization has submitted. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const auth = await requireApiAuth();
    if ("error" in auth) return auth.error;
    const { txId, docId } = await params;
    const ctx = await open(auth.ctx.userId, txId, docId);
    if (!ctx) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    const form = await loadHolderForm(docId);
    const copies = await listHolderCopies(docId, await organizationUserIds(ctx.access.holderOrganizationId));
    const locked = ctx.doc.workflowStatus === "signed";
    return NextResponse.json({
      ...form,
      fillable: form.fillable && !locked,
      readOnlyReason: locked ? "This document is signed. You can read it and download it." : form.readOnlyReason,
      workflowStatus: ctx.doc.workflowStatus,
      kind: ctx.access.kind,
      copies,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Submit the account holder's parts. The server accepts only this account's own red parts, refuses while any is empty
 * (naming each), saves a new version of the document and hands it to Finekarts for review. An agent must state that they are
 * authorized in writing to act for the end buyer, and that statement is recorded.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const auth = await requireApiAuth();
    if ("error" in auth) return auth.error;
    const { txId, docId } = await params;
    const ctx = await open(auth.ctx.userId, txId, docId);
    if (!ctx) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    if (ctx.doc.workflowStatus === "signed") {
      return NextResponse.json({ error: "This document is signed. You can read it but not change it." }, { status: 409 });
    }
    const body = (await request.json().catch(() => ({}))) as { values?: Record<string, unknown>; authorized?: boolean };
    if (ctx.access.kind === "agent" && body.authorized !== true) {
      return NextResponse.json(
        { error: "To fill this in for the end buyer you must confirm that you are authorized in writing to act on their behalf. Otherwise send the end buyer a link." },
        { status: 422 },
      );
    }
    const result = await submitHolderForm({
      documentId: docId,
      userId: auth.ctx.userId,
      values: body.values ?? {},
      onBehalfOfEndBuyer: ctx.access.kind === "agent",
    });
    await notifyAdmins({
      type: "document_holder_submitted",
      title: `Order ${ctx.access.tx.transactionNumber}: ${ctx.access.kind === "agent" ? "the agent" : "the buyer"} submitted ${ctx.doc.title}`,
      body: "The completed document is waiting for your review. Open the order, then Documents.",
      href: `/admin/transactions/${txId}`,
    });
    return NextResponse.json({ ok: true, submitted: true, version: result.version, versionId: result.versionId });
  } catch (error) {
    if (error instanceof HolderFormError) {
      const status = error.code === "missing" ? 422 : error.code === "not_found" ? 404 : 409;
      return NextResponse.json({ error: error.message, missing: error.missing }, { status });
    }
    return handleApiError(error);
  }
}
