import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { loadAgentOrder } from "@/lib/portal/agent-orders";
import { getDocumentDownloadUrl } from "@/lib/transactions/trade-document-service";

export const runtime = "nodejs";

/** The agent downloads a document the buyer side sees (to pass it on to the end buyer). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "agent:access" });
    if ("error" in auth) return auth.error;
    const { id, docId } = await params;
    const { tx } = await loadAgentOrder(auth.ctx.userId, id);
    if (!Types.ObjectId.isValid(docId)) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const { Document } = await import("@/models");
    const doc = await Document.findOne({ _id: docId, transactionId: tx._id, deletedAt: null, buyerVisible: true, internalOnly: { $ne: true } }).lean();
    if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const result = await getDocumentDownloadUrl({
      documentId: docId,
      versionId: request.nextUrl.searchParams.get("versionId") ?? undefined,
      userId: auth.ctx.userId,
      external: true,
    });
    return NextResponse.json({ ok: true, url: result.url, filename: result.filename });
  } catch (error) {
    if (error instanceof Error && error.message === "document_not_found") return NextResponse.json({ error: "Document not found." }, { status: 404 });
    if (error instanceof Error && error.message === "version_not_found") return NextResponse.json({ error: "Nothing has been sent for this document yet." }, { status: 404 });
    return handleApiError(error);
  }
}
