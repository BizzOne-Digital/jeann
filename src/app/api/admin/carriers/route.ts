import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { CarrierError } from "@/lib/carriers/provider";
import { addCustomCarrier, listCarriers, updateCarrier } from "@/lib/carriers/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patch = z.object({
  key: z.string().trim().min(1).max(60),
  status: z.enum(["not_connected", "test", "sandbox", "live", "disabled"]).optional(),
  accountOwner: z.enum(["finekarts", "shipper"]).optional(),
  notes: z.string().trim().max(1000).optional(),
});
const add = z.object({ name: z.string().trim().min(2).max(80) });

/** Admin: the list of logistics companies with their status and account owner. No credentials are stored or shown. */
export async function GET() {
  try {
    const auth = await requireApiAuth({ permissions: "settings:manage" });
    if ("error" in auth) return auth.error;
    return NextResponse.json({ carriers: await listCarriers() });
  } catch (error) {
    if (error instanceof CarrierError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "settings:manage" });
    if ("error" in auth) return auth.error;
    const parsed = patch.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Check the company, status and account owner." }, { status: 422 });
    await updateCarrier({ ...parsed.data, actorUserId: auth.ctx.userId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CarrierError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}

/** Admin: add a company that is not in the built-in list. */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "settings:manage" });
    if ("error" in auth) return auth.error;
    const parsed = add.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Enter the company name." }, { status: 422 });
    const key = await addCustomCarrier({ name: parsed.data.name, actorUserId: auth.ctx.userId });
    return NextResponse.json({ ok: true, key });
  } catch (error) {
    if (error instanceof CarrierError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}
