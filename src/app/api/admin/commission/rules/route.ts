import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { saveCommissionRules } from "@/lib/commission/service";
import { validateRules } from "@/lib/commission/rules";

export const runtime = "nodejs";

const schema = z.object({ base: z.number(), cap: z.number() });

/** Managers only: change the base rate and the cap per metric ton. Schedules already issued keep their rate. */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Enter the base rate and the cap." }, { status: 422 });
    const error = validateRules(parsed.data.base, parsed.data.cap);
    if (error) return NextResponse.json({ error }, { status: 422 });
    await saveCommissionRules(parsed.data.base, parsed.data.cap, auth.ctx.userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
