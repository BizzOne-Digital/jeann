import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { resolveHolderAccess, organizationUserIds } from "@/lib/documents/holder-access";
import { getDocumentDownloadUrl } from "@/lib/transactions/trade-document-service";

export const runtime = "nodejs";

/**
 * A copy of what this organization submitted (or of a version Finekarts released to it), as a PDF. Only versions of this
 * document that were uploaded by someone in the same organization, or that Finekarts sent or signed, can be downloaded.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ txId: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth();
    if ("error" in auth) return auth.error;
    const { txId, docId } = await params;
    const access = await resolveHolderAccess(auth.ctx.userId, txId);
    const versionId = request.nextUrl.searchParams.get("versionId") ?? "";
    if (!Types.ObjectId.isValid(docId) || !Types.ObjectId.isValid(versionId)) {
      return NextResponse.json({ error: "Copy not found." }, { status: 404 });
    }
    const { Document, DocumentVersion } = await import("@/models");
    const doc = await Document.findOne({ _id: docId, transactionId: access.tx._id, deletedAt: null, buyerVisible: true, internalOnly: { $ne: true } }).select("_id").lean();
    const version = await DocumentVersion.findOne({ _id: versionId, documentId: docId }).select("uploadedBy status").lean();
    if (!doc || !version) return NextResponse.json({ error: "Copy not found." }, { status: 404 });
    const mine = (await organizationUserIds(access.holderOrganizationId)).includes(String(version.uploadedBy));
    if (!mine && !["sent", "signed"].includes(String(version.status))) {
      return NextResponse.json({ error: "Copy not found." }, { status: 404 });
    }
    const { url, filename } = await getDocumentDownloadUrl({ documentId: docId, versionId, userId: auth.ctx.userId });
    return NextResponse.json({ url, filename });
  } catch (error) {
    return handleApiError(error);
  }
}
