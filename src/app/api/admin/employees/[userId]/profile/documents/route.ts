import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { loadInternalEmployee } from "@/lib/admin/employee-profile";
import { getStorageProvider } from "@/lib/storage";
import { readPrivateObject } from "@/lib/storage/local";
import { UPLOAD_MIME_TYPES } from "@/lib/uploads/constants";
import { HR_DOCUMENT_CATEGORIES } from "@/models/EmployeeProfile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ userId: string }> };
const MAX_BYTES = 15 * 1024 * 1024;

/** Upload one HR document into the staff member's folder. Private encrypted storage. Managers only. */
export async function POST(request: NextRequest, context: Ctx) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const { userId } = await context.params;
    await tryConnectMongo();
    const target = await loadInternalEmployee(userId);
    if (!target) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose a file to upload." }, { status: 422 });
    const mimeType = file.type || "application/octet-stream";
    const ext = UPLOAD_MIME_TYPES[mimeType];
    if (!ext) return NextResponse.json({ error: "The file must be a PDF, Word document or image." }, { status: 422 });
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "The file must be 15MB or smaller." }, { status: 422 });
    const title = String(form.get("title") ?? "").trim().slice(0, 200) || file.name.slice(0, 200);
    const category = String(form.get("category") ?? "other");
    if (!(HR_DOCUMENT_CATEGORIES as readonly string[]).includes(category)) return NextResponse.json({ error: "Unknown document category." }, { status: 422 });

    const buffer = Buffer.from(await file.arrayBuffer());
    const storageKey = `hr/${userId}/${Date.now()}-${randomBytes(8).toString("hex")}.${ext}`;
    await getStorageProvider().putPrivate({ key: storageKey, body: buffer, mimeType, filename: file.name });
    const { EmployeeProfile } = await import("@/models");
    const doc = { _id: new Types.ObjectId(), title, category, storageKey, filename: file.name.slice(0, 200), mimeType, size: buffer.length, uploadedByUserId: auth.ctx.userId, uploadedAt: new Date() };
    await EmployeeProfile.updateOne({ userId: target.user._id }, { $push: { documents: doc } }, { upsert: true });
    await writeAuditEvent({ action: "employee_document.uploaded", targetType: "employee", targetId: userId, actorUserId: auth.ctx.userId, result: "success", metadata: { documentId: String(doc._id), category } });
    return NextResponse.json({ ok: true, id: String(doc._id) });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Download one HR document (?docId=). Every download is recorded. */
export async function GET(request: NextRequest, context: Ctx) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const { userId } = await context.params;
    const docId = request.nextUrl.searchParams.get("docId") ?? "";
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(docId)) return NextResponse.json({ error: "Not found." }, { status: 404 });
    await tryConnectMongo();
    if (!(await loadInternalEmployee(userId))) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const { EmployeeProfile } = await import("@/models");
    const profile = await EmployeeProfile.findOne({ userId: new Types.ObjectId(userId) }).lean();
    const doc = profile?.documents.find((d: { _id: Types.ObjectId }) => String(d._id) === docId);
    if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const bytes = await readPrivateObject(doc.storageKey);
    await writeAuditEvent({ action: "employee_document.downloaded", targetType: "employee", targetId: userId, actorUserId: auth.ctx.userId, result: "success", metadata: { documentId: docId } });
    const safe = doc.filename.replace(/[^\w.\- ]+/g, "_");
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: { "Content-Type": doc.mimeType, "Content-Length": String(bytes.length), "Content-Disposition": `attachment; filename="${safe}"`, "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Remove one HR document (?docId=). */
export async function DELETE(request: NextRequest, context: Ctx) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const { userId } = await context.params;
    const docId = request.nextUrl.searchParams.get("docId") ?? "";
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(docId)) return NextResponse.json({ error: "Not found." }, { status: 404 });
    await tryConnectMongo();
    if (!(await loadInternalEmployee(userId))) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const { EmployeeProfile } = await import("@/models");
    const profile = await EmployeeProfile.findOne({ userId: new Types.ObjectId(userId) }).lean();
    const doc = profile?.documents.find((d: { _id: Types.ObjectId }) => String(d._id) === docId);
    if (!doc) return NextResponse.json({ error: "Not found." }, { status: 404 });
    await EmployeeProfile.updateOne({ userId: new Types.ObjectId(userId) }, { $pull: { documents: { _id: new Types.ObjectId(docId) } } });
    await getStorageProvider().delete(doc.storageKey).catch(() => undefined);
    await writeAuditEvent({ action: "employee_document.deleted", targetType: "employee", targetId: userId, actorUserId: auth.ctx.userId, result: "success", metadata: { documentId: docId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
