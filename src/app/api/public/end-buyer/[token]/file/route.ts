import { NextRequest, NextResponse } from "next/server";
import { resolveEndBuyerLink } from "@/lib/end-buyer/links";
import { signableVersion } from "@/lib/end-buyer/sign-service";
import { readStoredObject } from "@/lib/end-buyer/sign";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { getClientIp } from "@/lib/api/request-meta";
import { writeAuditEvent } from "@/lib/audit/log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public: the end buyer downloads the PSA waiting for their signature (to read it, or to sign and stamp it by hand). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const ip = getClientIp(request) ?? "unknown";
  if (!checkRateLimit({ key: `end-buyer-file:${ip}`, limit: 30, windowMs: 10 * 60 * 1000 }).allowed) {
    return NextResponse.json({ error: "Too many attempts. Please wait a few minutes." }, { status: 429 });
  }
  const { token } = await params;
  const r = await resolveEndBuyerLink(token);
  if (!("link" in r) || !r.link || r.link.purpose !== "sign") return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  const { version, doc } = await signableVersion(r.link.documentId);
  if (!version?.storageKey) return NextResponse.json({ error: "Nothing to download yet." }, { status: 404 });
  const body = await readStoredObject(version.storageKey).catch(() => null);
  if (!body) return NextResponse.json({ error: "The file could not be read." }, { status: 500 });
  await writeAuditEvent({
    action: "file.download_by_end_buyer_link",
    targetType: "document",
    targetId: String(r.link.documentId),
    result: "success",
    metadata: { linkId: String(r.link._id), versionId: String(version._id) },
  });
  const name = (version.originalFilename ?? `${doc?.title ?? "document"}.pdf`).replace(/[^\w.\- ]/g, "_");
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": version.mimeType ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
