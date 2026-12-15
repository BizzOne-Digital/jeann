import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { loadForwardView } from "@/lib/transactions/supplier-forwarding";

export const runtime = "nodejs";

/** Staff: the verified suppliers an order can be forwarded to, with the ones that supply its product first. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "procurement:read" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id } = await params;
    if (!/^[a-f0-9]{24}$/i.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const view = await loadForwardView(id);
    if (!view) return NextResponse.json({ error: "Not found." }, { status: 404 });
    return NextResponse.json(view);
  } catch (error) {
    return handleApiError(error);
  }
}
