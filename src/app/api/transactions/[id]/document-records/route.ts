import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { documentRecords } from "@/lib/documents/verification";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Staff: the document records of an order (type, version, SHA-256, issuer, dates, verification). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "documents:read" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id } = await params;
    return NextResponse.json(await documentRecords(id));
  } catch (error) {
    return handleApiError(error);
  }
}
