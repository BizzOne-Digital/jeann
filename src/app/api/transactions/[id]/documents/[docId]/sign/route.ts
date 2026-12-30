import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { sendProformaWithSignedContract, uploadSignedDocument } from "@/lib/transactions/trade-document-service";
import { auditRequestMeta } from "@/lib/api/request-meta";
import { assertSignAllowed } from "@/lib/transactions/step-service";
import { assertSupplierTransactionAccess } from "@/lib/transactions/supplier-access";
import { assertBuyerTransactionAccess } from "@/lib/transactions/buyer-access";

import { buildSignedPdf, readStoredObject } from "@/lib/end-buyer/sign";
import { loadCompanyImage } from "@/lib/documents/signature-image";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; docId: string }> },
) {
  try {
    const auth = await requireApiAuth({ permissions: "documents:write" });
    if ("error" in auth) return auth.error;

    const { id: transactionId, docId } = await params;
    const { Transaction, Document } = await import("@/models");
    const tx = await Transaction.findById(transactionId).lean();
    if (!tx) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const doc = await Document.findById(docId)
      .select("transactionId buyerVisible supplierVisible internalOnly documentType")
      .lean();
    if (!doc || String(doc.transactionId) !== String(tx._id)) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    // Buyer signs on buyer transactions; supplier signs on supplier purchases; staff record Finekarts signature.
    let access: { organizationId: string };
    if (auth.ctx.isInternal) {
      access = { organizationId: String(tx.organizationId) };
    } else if (tx.side === "supplier") {
      access = await assertSupplierTransactionAccess(auth.ctx.userId);
    } else {
      access = await assertBuyerTransactionAccess(auth.ctx.userId);
    }
    if (String(tx.organizationId) !== access.organizationId) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    if (!auth.ctx.isInternal) {
      const visible = tx.side === "supplier" ? doc.supplierVisible : doc.buyerVisible;
      if (!visible || doc.internalOnly) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
    }
    const signer = auth.ctx.isInternal ? "staff" : "external";

    const form = await request.formData();
    const file = form.get("file");
    const versionId = String(form.get("versionId") ?? "");

    // An amended version that has been sent and not yet signed may be signed again, even though the
    // signing step was completed for the earlier version: nothing is final until the trade ends.
    let allowResign = false;
    if (/^[a-f0-9]{24}$/i.test(versionId)) {
      const { DocumentVersion } = await import("@/models");
      const target = await DocumentVersion.findOne({ _id: versionId, documentId: docId }).select("status").lean();
      allowResign = target?.status === "sent";
    }
    await assertSignAllowed({ tx, signer, allowResign });

    const signatoryName = String(form.get("signatoryName") ?? "");
    const signatoryTitle = form.get("signatoryTitle") ? String(form.get("signatoryTitle")) : undefined;

    // Finekarts counter-signs the PSA after the buyer: with no file, the saved Finekarts signature and stamp are placed
    // on a counter-signature page added to the PSA the buyer signed.
    const useSaved = auth.ctx.isInternal && doc.documentType === "spa" && !(file instanceof File);
    if ((!(file instanceof File) && !useSaved) || !versionId || !signatoryName) {
      return NextResponse.json({ error: "Invalid signature upload." }, { status: 422 });
    }

    let buffer: Buffer;
    let uploadName = "signed.pdf";
    let uploadMime = "application/pdf";
    if (useSaved) {
      const { DocumentVersion } = await import("@/models");
      const target = await DocumentVersion.findOne({ _id: versionId, documentId: docId }).lean();
      const signaturePng = await loadCompanyImage("signature");
      if (!target) return NextResponse.json({ error: "Not found." }, { status: 404 });
      if (!signaturePng) {
        return NextResponse.json({ error: "The Finekarts signature is not saved yet. Upload it in Admin > Signature and stamp, or upload a signed copy." }, { status: 422 });
      }
      const sealPng = await loadCompanyImage("seal");
      const original = target.storageKey ? await readStoredObject(target.storageKey).catch(() => null) : null;
      buffer = await buildSignedPdf({
        original,
        originalChecksum: String(target.checksum ?? ""),
        documentTitle: "PSA - counter-signature by Finekarts",
        orderNumber: tx.transactionNumber,
        signatoryName,
        signatoryTitle,
        signature: signaturePng,
        signatureKind: "png",
        stamp: sealPng ? { image: sealPng, kind: "png" } : undefined,
        signedAt: new Date(),
      });
      uploadName = `countersigned-${docId}.pdf`;
    } else {
      const f2 = file as File;
      buffer = Buffer.from(await f2.arrayBuffer());
      uploadName = f2.name;
      uploadMime = f2.type || "application/pdf";
    }
    const meta = auditRequestMeta(request);

    const result = await uploadSignedDocument({
      documentId: docId,
      versionId,
      actorUserId: auth.ctx.userId,
      signatoryName,
      signatoryTitle,
      buffer,
      filename: uploadName,
      mimeType: uploadMime,
      method: auth.ctx.isInternal ? "admin_recorded_external" : "controlled_upload",
      signer,
      organizationId: access.organizationId,
      transactionId,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });

    // Finekarts has now counter-signed the PSA, so the PSA is a contract. Finekarts sends the buyer a copy of
    // the contract together with the Proforma Invoice. The copy is the signed version the buyer already sees;
    // the Proforma goes now if it is approved, otherwise staff are told to finish and send it.
    let contractCopy: { sent: string[]; notReady: string[]; missing: string[] } | undefined;
    if (auth.ctx.isInternal && doc.documentType === "spa" && tx.side !== "supplier") {
      contractCopy = await sendProformaWithSignedContract({ transactionId, actorUserId: auth.ctx.userId });
    }

    return NextResponse.json({ ok: true, checksum: result.checksum, contractCopy });
  } catch (error) {
    return handleApiError(error);
  }
}
