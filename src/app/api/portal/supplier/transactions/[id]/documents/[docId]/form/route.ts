import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { assertSupplierTransactionAccess, loadProcurementTransactionForSupplier } from "@/lib/transactions/supplier-access";
import { buildAccountForm } from "@/lib/documents/account-form";
import { cleanDocumentDetails, documentDetailsSchemaFor } from "@/lib/organizations/document-details";
import { writeAuditEvent } from "@/lib/audit/log";
import { notifyAdmins } from "@/lib/notifications/service";

export const runtime = "nodejs";

async function loadContext(userId: string, transactionId: string, docId: string) {
  const access = await assertSupplierTransactionAccess(userId);
  const tx = await loadProcurementTransactionForSupplier(transactionId, access.organizationId);
  if (!Types.ObjectId.isValid(docId)) return null;
  const { Document, Organization } = await import("@/models");
  const doc = await Document.findOne({ _id: docId, transactionId: tx._id, deletedAt: null, supplierVisible: true }).lean();
  if (!doc) return null;
  const org = await Organization.findById(access.organizationId).select("documentDetails").lean();
  const saved = cleanDocumentDetails("supplier", org?.documentDetails as Record<string, unknown> | undefined);
  return { tx, doc, access, saved };
}

/** The supplier reads the whole document and sees which red parts are theirs to fill. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "procurement:read" });
    if ("error" in auth) return auth.error;
    const { id, docId } = await params;
    const ctx = await loadContext(auth.ctx.userId, id, docId);
    if (!ctx) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    const form = await buildAccountForm({ documentId: docId, kind: "supplier", details: ctx.saved });
    return NextResponse.json({ title: ctx.doc.title, ...form });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * preview: shows the document with what was typed, nothing is saved.
 * submit: refuses with the names of the parts still empty; otherwise saves them to the company details and tells Finekarts.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "procurement:read" });
    if ("error" in auth) return auth.error;
    const { id, docId } = await params;
    const ctx = await loadContext(auth.ctx.userId, id, docId);
    if (!ctx) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    const body = (await request.json().catch(() => ({}))) as { action?: string; values?: Record<string, unknown> };
    const parsed = documentDetailsSchemaFor("supplier").safeParse(body.values ?? {});
    if (!parsed.success) return NextResponse.json({ error: "One of the entries is not valid or is too long." }, { status: 422 });
    const merged = { ...ctx.saved, ...cleanDocumentDetails("supplier", parsed.data as Record<string, unknown>) };

    const form = await buildAccountForm({ documentId: docId, kind: "supplier", details: merged });
    if (!form.fillable) return NextResponse.json({ error: "This document was edited by Finekarts and is read-only here.", ...form }, { status: 409 });
    if (body.action !== "submit") return NextResponse.json({ ok: true, ...form });

    if (form.missing.length) {
      return NextResponse.json(
        { error: "Please complete: " + form.missing.map((f) => f.label).join(", ") + ".", ...form },
        { status: 422 },
      );
    }
    const { Organization } = await import("@/models");
    await Organization.updateOne({ _id: ctx.access.organizationId }, { $set: { documentDetails: merged } });
    await writeAuditEvent({
      action: "document.form_submitted",
      targetType: "document",
      targetId: docId,
      actorUserId: auth.ctx.userId,
      result: "success",
      metadata: { transactionId: id, fields: form.fields.map((f) => f.key) },
    });
    await notifyAdmins({
      type: "document_form_submitted",
      title: `Order ${ctx.tx.transactionNumber}: the supplier completed the form for ${ctx.doc.title}`,
      body: "The parts the supplier fills are complete.",
      href: `/admin/transactions/${id}`,
    });
    return NextResponse.json({ ok: true, submitted: true, ...form });
  } catch (error) {
    return handleApiError(error);
  }
}
