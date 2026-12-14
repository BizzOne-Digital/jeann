import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { VerificationError, setDocumentVerification } from "@/lib/documents/verification";
import { assertTransactionUnlocked } from "@/lib/transactions/step-service";

export const runtime = "nodejs";

const schema = z.object({
  status: z.enum(["UNDER_REVIEW", "SOURCE_VERIFIED", "REJECTED"]),
  source: z.string().trim().max(300).optional(),
  reason: z.string().trim().max(1000).optional(),
  issuer: z.string().trim().max(200).optional(),
  issueDate: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
});

/** Staff review a document: under review, verified against its source (the source is named), or rejected (with a reason). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "documents:approve" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id, docId } = await params;
    const parsed = schema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Choose UNDER_REVIEW, SOURCE_VERIFIED or REJECTED." }, { status: 422 });
    await assertTransactionUnlocked(id);
    const r = await setDocumentVerification({ transactionId: id, documentId: docId, actorUserId: auth.ctx.userId, ...parsed.data });
    return NextResponse.json({ ok: true, ...r });
  } catch (error) {
    if (error instanceof VerificationError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}
