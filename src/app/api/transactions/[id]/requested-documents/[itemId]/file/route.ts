import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { assertBuyerTransactionAccess } from "@/lib/transactions/buyer-access";
import { assertSupplierTransactionAccess } from "@/lib/transactions/supplier-access";
import { assertTransactionUnlocked } from "@/lib/transactions/step-service";
import { REQUESTED_FILE_MAX_BYTES, RequestedFileError, attachRequestedDocumentFile } from "@/lib/transactions/requested-documents-service";
import { MIME, readStoredObject, sniffFile } from "@/lib/end-buyer/sign";

export const runtime = "nodejs";

const EXT: Record<string, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" };

/** The supplier uploads the file for a document Finekarts asked for (staff can upload for them). The buyer cannot upload here. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "documents:write" });
    if ("error" in auth) return auth.error;
    const { id, itemId } = await params;
    const { Transaction } = await import("@/models");
    const tx = await Transaction.findById(id).select("organizationId side").lean();
    if (!tx) return NextResponse.json({ error: "Not found." }, { status: 404 });
    if (!auth.ctx.isInternal) {
      if (tx.side !== "supplier") return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      const access = await assertSupplierTransactionAccess(auth.ctx.userId);
      if (access.organizationId !== String(tx.organizationId)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    await assertTransactionUnlocked(id);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose the file to upload." }, { status: 422 });
    if (file.size > REQUESTED_FILE_MAX_BYTES) return NextResponse.json({ error: "The file is too large (15 MB maximum)." }, { status: 413 });
    const buffer = Buffer.from(await file.arrayBuffer());
    const kind = sniffFile(buffer);
    if (!kind) return NextResponse.json({ error: "Upload a PDF, PNG or JPG file." }, { status: 422 });
    const item = await attachRequestedDocumentFile({
      transactionId: id,
      itemId,
      buffer,
      mimeType: MIME[kind],
      userId: auth.ctx.userId,
      actor: auth.ctx.isInternal ? "staff" : "supplier",
    });
    return NextResponse.json({ ok: true, item });
  } catch (error) {
    if (error instanceof RequestedFileError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}

/**
 * Download. Staff: any file (add ?source=supplier on a buyer item to check the supplier's file before release). The supplier: its own
 * file. The buyer: only a file Finekarts has released. The file name is built from the order number and the document name, never
 * from the name the supplier gave the file, so it cannot reveal who the supplier is.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "documents:read" });
    if ("error" in auth) return auth.error;
    const { id, itemId } = await params;
    const { Transaction, RequestedDocument } = await import("@/models");
    const tx = await Transaction.findById(id).select("organizationId side transactionNumber").lean();
    if (!tx) return NextResponse.json({ error: "Not found." }, { status: 404 });
    if (!auth.ctx.isInternal) {
      const access = tx.side === "supplier" ? await assertSupplierTransactionAccess(auth.ctx.userId) : await assertBuyerTransactionAccess(auth.ctx.userId);
      if (access.organizationId !== String(tx.organizationId)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    let item = await RequestedDocument.findOne({ _id: itemId, transactionId: tx._id, deletedAt: null }).lean();
    if (!item) return NextResponse.json({ error: "Not found." }, { status: 404 });
    if (auth.ctx.isInternal && request.nextUrl.searchParams.get("source") === "supplier" && item.mirroredItemId) {
      item = await RequestedDocument.findOne({ _id: item.mirroredItemId, deletedAt: null }).lean();
    }
    if (!item?.file) return NextResponse.json({ error: "There is no file for this document yet." }, { status: 404 });
    const bytes = await readStoredObject(item.file.storageKey);
    const ext = EXT[item.file.mimeType] ?? "bin";
    const slug = item.title.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "document";
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": item.file.mimeType,
        "Content-Disposition": `attachment; filename="${tx.transactionNumber}_${slug}.${ext}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
