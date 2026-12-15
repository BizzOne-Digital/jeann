import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { loadAgentOrder } from "@/lib/portal/agent-orders";
import { assertDocumentAllowed } from "@/lib/transactions/step-service";
import { uploadTransactionDocument } from "@/lib/transactions/trade-document-service";
import { writeAuditEvent } from "@/lib/audit/log";

export const runtime = "nodejs";

// What the end buyer hands to the agent to pass on to Finekarts. The rules of the order's steps still apply.
const metaSchema = z.object({
  documentType: z.enum(["icpo", "cis", "rwa", "fis", "passport_copy", "letter_of_credit", "contract_amendment", "other"]),
  title: z.string().trim().min(1).max(200),
});

/** The agent passes a document of the end buyer on to Finekarts. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "agent:access" });
    if ("error" in auth) return auth.error;
    const { id } = await params;
    const { tx } = await loadAgentOrder(auth.ctx.userId, id);

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "File required." }, { status: 422 });
    const parsed = metaSchema.safeParse({ documentType: form.get("documentType"), title: form.get("title") });
    if (!parsed.success) return NextResponse.json({ error: "Choose the document type and give it a title." }, { status: 422 });
    if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: "File is too large (10 MB maximum)." }, { status: 413 });

    await assertDocumentAllowed({ tx, isInternal: false, documentType: parsed.data.documentType, action: "upload" });

    const result = await uploadTransactionDocument({
      transactionId: String(tx._id),
      organizationId: String(tx.organizationId),
      actorUserId: auth.ctx.userId,
      documentType: parsed.data.documentType,
      title: parsed.data.title,
      buffer: Buffer.from(await file.arrayBuffer()),
      filename: file.name,
      mimeType: file.type || "application/pdf",
      buyerVisible: true,
      supplierVisible: false,
      submitForReview: true,
    });
    await writeAuditEvent({
      action: "agent.document_passed_on",
      targetType: "document",
      targetId: String(result.document._id),
      actorUserId: auth.ctx.userId,
      result: "success",
      metadata: { transactionId: String(tx._id), documentType: parsed.data.documentType },
    });
    return NextResponse.json({ ok: true, documentId: String(result.document._id) });
  } catch (error) {
    return handleApiError(error);
  }
}
