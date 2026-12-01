import { NextRequest } from "next/server";
import { replyToIntermediaryDeal } from "@/lib/portal/intermediary-deals";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return replyToIntermediaryDeal(request, "broker", id);
}
