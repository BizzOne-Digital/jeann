import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { auditRequestMeta } from "@/lib/api/request-meta";
import { assertBuyerTransactionAccess } from "@/lib/transactions/buyer-access";
import { assertSupplierTransactionAccess } from "@/lib/transactions/supplier-access";
import { SignProblem, signOnScreen } from "@/lib/end-buyer/sign-service";

export const runtime = "nodejs";

/** The buyer (or supplier) signs the PSA on screen: signature, company stamp, director's passport. Finekarts staff do not use this. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "documents:write" });
    if ("error" in auth) return auth.error;
    if (auth.ctx.isInternal) return NextResponse.json({ error: "Finekarts staff sign through the admin tools." }, { status: 403 });
    const { id: transactionId, docId } = await params;
    const { Transaction, Document } = await import("@/models");
    const tx = await Transaction.findById(transactionId).select("organizationId side").lean();
    const doc = await Document.findById(docId).select("transactionId buyerVisible supplierVisible internalOnly").lean();
    if (!tx || !doc || String(doc.transactionId) !== String(tx._id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const side = tx.side === "supplier" ? "supplier" : "buyer";
    const access = side === "supplier" ? await assertSupplierTransactionAccess(auth.ctx.userId) : await assertBuyerTransactionAccess(auth.ctx.userId);
    if (String(tx.organizationId) !== access.organizationId) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    if (doc.internalOnly || !(side === "supplier" ? doc.supplierVisible : doc.buyerVisible)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    const meta = auditRequestMeta(request);
    const out = await signOnScreen({
      transactionId,
      documentId: docId,
      organizationId: access.organizationId,
      userId: auth.ctx.userId,
      side,
      form: await request.formData(),
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });
    return NextResponse.json(out);
  } catch (error) {
    if (error instanceof SignProblem) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}
