import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { agentOrderView, loadAgentOrder } from "@/lib/portal/agent-orders";

export const runtime = "nodejs";

/** An agent opens one order of their own deal: stage, steps and the documents the buyer side sees. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "agent:access" });
    if ("error" in auth) return auth.error;
    const { id } = await params;
    const { tx } = await loadAgentOrder(auth.ctx.userId, id);
    return NextResponse.json(await agentOrderView(tx));
  } catch (error) {
    return handleApiError(error);
  }
}
