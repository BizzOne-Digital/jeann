import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { loadDocumentForm } from "@/lib/transactions/trade-document-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = ["sco", "fco", "icpo", "spa", "proposed_lc_wording", "proforma_invoice", "commercial_invoice"];

/** Staff: the skeleton of a document with this order's details filled in, for the fill-in form inside a workflow step. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "documents:write" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id } = await params;
    const type = request.nextUrl.searchParams.get("type") ?? "";
    if (!TYPES.includes(type)) return NextResponse.json({ error: "Unknown document type." }, { status: 422 });
    const form = await loadDocumentForm(id, type);
    if (!form) return NextResponse.json({ error: "Not found." }, { status: 404 });
    return NextResponse.json(form);
  } catch (error) {
    return handleApiError(error);
  }
}
