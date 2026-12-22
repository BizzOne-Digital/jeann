import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const runtime = "nodejs";

const KEYS = ["agent_portal_terms", "broker_portal_terms"] as const;

/** Current published agent and broker terms (newest version of each). */
export async function GET() {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    await tryConnectMongo();
    const { TermsDocument } = await import("@/models");
    const items = [];
    for (const key of KEYS) {
      const doc = await TermsDocument.findOne({ key, locale: "en" }).sort({ version: -1 }).lean();
      items.push(doc ? { key, version: doc.version, title: doc.title, body: doc.body, publishedAt: doc.publishedAt ?? null } : { key, version: 0, title: "", body: "", publishedAt: null });
    }
    return NextResponse.json({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

const schema = z.object({
  key: z.enum(KEYS),
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(50, "The terms text is too short. Paste the full terms.").max(200000),
});

/**
 * Publishes a new version of the agent terms or the broker terms. Every agent (or broker) account then has to accept the new
 * version before it can trade; the acceptance is stored with date, version and a hashed IP address.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid terms." }, { status: 422 });
    }
    await tryConnectMongo();
    const { TermsDocument } = await import("@/models");
    const latest = await TermsDocument.findOne({ key: parsed.data.key, locale: "en" }).sort({ version: -1 }).lean();
    const version = (latest?.version ?? 0) + 1;
    const now = new Date();
    await TermsDocument.create({
      key: parsed.data.key,
      version,
      locale: "en",
      title: parsed.data.title,
      body: parsed.data.body,
      effectiveAt: now,
      publishedAt: now,
      requiresAcceptance: true,
    });
    await writeAuditEvent({
      action: "terms.published",
      targetType: "terms",
      targetId: `${parsed.data.key}:${version}`,
      actorUserId: auth.ctx.userId,
      result: "success",
    });
    return NextResponse.json({ ok: true, version });
  } catch (error) {
    return handleApiError(error);
  }
}
