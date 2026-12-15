import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";

export const runtime = "nodejs";

const schema = z.object({ productIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(500) });

/** Staff: record which products a supplier supplies. The order desk uses it to list the suppliers for an order. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "procurement:write" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id } = await params;
    if (!/^[a-f0-9]{24}$/i.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 422 });

    const { Organization, Product } = await import("@/models");
    const org = await Organization.findOne({ _id: id, type: "supplier", deletedAt: null });
    if (!org) return NextResponse.json({ error: "Not found." }, { status: 404 });
    // Only products that exist can be recorded.
    const existing = await Product.find({ _id: { $in: parsed.data.productIds }, deletedAt: null }).select("_id").lean();
    org.suppliedProductIds = existing.map((p: { _id: Types.ObjectId }) => p._id);
    await org.save();

    await writeAuditEvent({
      action: "supplier.products_updated",
      targetType: "organization",
      targetId: id,
      actorUserId: auth.ctx.userId,
      metadata: { count: existing.length },
    });
    return NextResponse.json({ ok: true, count: existing.length });
  } catch (error) {
    return handleApiError(error);
  }
}
