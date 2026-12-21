import { NextRequest } from "next/server";
import { downloadIntermediaryDealFile } from "@/lib/portal/intermediary-deals";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return downloadIntermediaryDealFile("broker", id);
}
