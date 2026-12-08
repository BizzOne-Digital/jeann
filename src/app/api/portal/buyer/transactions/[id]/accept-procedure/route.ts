import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { assertBuyerTransactionAccess, loadTransactionForBuyer } from "@/lib/transactions/buyer-access";
import { writeAuditEvent } from "@/lib/audit/log";

export const runtime = "nodejs";

/**
 * The buyer accepts the steps and deadlines of the SCO or FCO. This comes before the ICPO, which is irrevocable.
 * It is done once, by the buyer, and recorded with who accepted it and when.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "transactions:read" });
    if ("error" in auth) return auth.error;
    const access = await assertBuyerTransactionAccess(auth.ctx.userId);
    const { id } = await params;
    const tx = await loadTransactionForBuyer(id, auth.ctx.userId, access.organizationId);
    const { Transaction } = await import("@/models");
    const already = Boolean(tx.procedureAcceptedAt);
    if (!already) {
      await Transaction.updateOne({ _id: tx._id }, { $set: { procedureAcceptedAt: new Date(), procedureAcceptedByUserId: auth.ctx.userId } });
      await writeAuditEvent({
        action: "transaction.procedure_accepted",
        targetType: "transaction",
        targetId: String(tx._id),
        actorUserId: auth.ctx.userId,
        result: "success",
        metadata: { transactionNumber: tx.transactionNumber },
      });
    }
    return NextResponse.json({ ok: true, alreadyAccepted: already });
  } catch (error) {
    return handleApiError(error);
  }
}
