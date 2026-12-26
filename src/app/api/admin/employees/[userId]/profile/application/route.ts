import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { findCareerApplication, loadInternalEmployee } from "@/lib/admin/employee-profile";
import { parseUploadPublicUrl } from "@/lib/uploads/constants";
import { getStoredUploadBinary } from "@/lib/uploads/stored-upload-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ userId: string }> };

/** The dossier (CV) the person uploaded with their career application. Signed-in managers only; never a public link. */
export async function GET(_request: NextRequest, context: Ctx) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const { userId } = await context.params;
    await tryConnectMongo();
    const target = await loadInternalEmployee(userId);
    if (!target) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const app = await findCareerApplication(userId, target.user.email);
    const ref = app ? parseUploadPublicUrl(app.resumeUrl) : null;
    const file = ref ? await getStoredUploadBinary(ref.folder, ref.filename) : null;
    if (!app || !file) return NextResponse.json({ error: "No dossier on file." }, { status: 404 });
    await writeAuditEvent({ action: "employee_application.downloaded", targetType: "employee", targetId: userId, actorUserId: auth.ctx.userId, result: "success", metadata: { reference: app.reference } });
    const safe = app.resumeFilename.replace(/[^\w.\- ]+/g, "_");
    return new NextResponse(new Uint8Array(file.data), {
      status: 200,
      headers: { "Content-Type": file.mimeType, "Content-Length": String(file.size), "Content-Disposition": `attachment; filename="${safe}"`, "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
