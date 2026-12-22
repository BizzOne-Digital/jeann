import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { assertTransactionUnlocked } from "@/lib/transactions/step-service";
import { RequestedFileError, releaseRequestedDocumentToBuyer } from "@/lib/transactions/requested-documents-service";

export const runtime = "nodejs";

/** Staff release the supplier's file to the buyer, on the buyer's own transaction, after checking it. */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "documents:write" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id, itemId } = await params;
    await assertTransactionUnlocked(id);
    const item = await releaseRequestedDocumentToBuyer({ transactionId: id, itemId, userId: auth.ctx.userId });
    return NextResponse.json({ ok: true, item });
  } catch (error) {
    if (error instanceof RequestedFileError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}
