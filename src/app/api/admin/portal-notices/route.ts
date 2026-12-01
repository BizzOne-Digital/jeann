import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { adminDeniedResponse, requireAdminApiSession } from "@/lib/admin/require-admin-api";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { writeAuditEvent } from "@/lib/audit/log";
import { NOTICE_KEYS } from "@/lib/content/portal-notices";

export const runtime = "nodejs";

const schema = z.object({
  key: z.string().refine((k) => (NOTICE_KEYS as string[]).includes(k), "Unknown notice."),
  /** The new wording. Empty or null restores the built-in text. */
  text: z.string().trim().max(4000).nullable(),
});

/** Admin: save the wording of one warning, or restore its built-in text. */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireAdminApiSession();
    if (!session) return adminDeniedResponse();
    if (!(await tryConnectMongo())) return NextResponse.json({ error: "Service temporarily unavailable." }, { status: 503 });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 422 });

    const { PortalNotice } = await import("@/models");
    const { key, text } = parsed.data;
    if (!text) {
      await PortalNotice.deleteOne({ key });
    } else {
      await PortalNotice.updateOne(
        { key },
        { $set: { text, updatedByUserId: new Types.ObjectId(session.userId) } },
        { upsert: true },
      );
    }
    await writeAuditEvent({
      action: text ? "portal_notice.updated" : "portal_notice.restored",
      targetType: "portal_notice",
      targetId: key,
      actorUserId: session.userId,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[admin/portal-notices]", error);
    return NextResponse.json({ error: "Unable to save the notice." }, { status: 500 });
  }
}
