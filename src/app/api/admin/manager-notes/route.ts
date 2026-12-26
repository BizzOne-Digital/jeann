import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const runtime = "nodejs";

/** Private manager note. Managers only (users:write); nobody else can read or change it. */
export async function GET() {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    await tryConnectMongo();
    const { ManagerNote } = await import("@/models");
    const note = await ManagerNote.findOne({ key: "agent_guidance" }).lean();
    return NextResponse.json({ body: note?.body ?? "", updatedAt: (note as { updatedAt?: Date } | null)?.updatedAt ?? null });
  } catch (error) {
    return handleApiError(error);
  }
}

const schema = z.object({ body: z.string().max(20000) });

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "The note is too long." }, { status: 422 });
    await tryConnectMongo();
    const { ManagerNote } = await import("@/models");
    await ManagerNote.findOneAndUpdate(
      { key: "agent_guidance" },
      { $set: { body: parsed.data.body, updatedByUserId: auth.ctx.userId } },
      { upsert: true, new: true },
    );
    await writeAuditEvent({ action: "manager_note.updated", targetType: "manager_note", targetId: "agent_guidance", actorUserId: auth.ctx.userId, result: "success" });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
