import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const runtime = "nodejs";

const KEYS = ["agent_portal_terms", "broker_portal_terms", "buyer_portal_terms"] as const;

type Slim = { version: number; title: string; body: string; at: Date | null };

/** Published version and unpublished draft of the agent, broker and buyer terms. */
export async function GET() {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    await tryConnectMongo();
    const { TermsDocument } = await import("@/models");
    const items = [];
    for (const key of KEYS) {
      const published = await TermsDocument.findOne({ key, locale: "en", publishedAt: { $ne: null } }).sort({ version: -1 }).lean();
      const draft = await TermsDocument.findOne({ key, locale: "en", publishedAt: null }).sort({ version: -1 }).lean();
      const slim = (d: typeof published, at: Date | null | undefined): Slim | null =>
        d ? { version: d.version, title: d.title, body: d.body, at: at ?? null } : null;
      items.push({
        key,
        published: slim(published, published?.publishedAt),
        draft: slim(draft, (draft as { updatedAt?: Date } | null)?.updatedAt),
      });
    }
    return NextResponse.json({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

const schema = z.object({
  key: z.enum(KEYS),
  action: z.enum(["save_draft", "publish"]),
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(50, "The terms text is too short. Paste the full terms.").max(200000),
});

/**
 * Saves a draft (nobody is asked to accept it) or publishes the terms. Every publish is a new version: every agent, broker
 * or buyer account then has to accept it before it can trade. Acceptances are stored with date, version and a hashed IP.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid terms." }, { status: 422 });
    }
    const { key, action, title, body } = parsed.data;
    await tryConnectMongo();
    const { TermsDocument } = await import("@/models");
    const draft = await TermsDocument.findOne({ key, locale: "en", publishedAt: null }).sort({ version: -1 });
    const now = new Date();

    if (action === "save_draft") {
      if (draft) {
        draft.title = title;
        draft.body = body;
        await draft.save();
        await writeAuditEvent({ action: "terms.draft_saved", targetType: "terms", targetId: `${key}:${draft.version}`, actorUserId: auth.ctx.userId, result: "success" });
        return NextResponse.json({ ok: true, draftVersion: draft.version });
      }
      const latest = await TermsDocument.findOne({ key, locale: "en" }).sort({ version: -1 }).lean();
      const version = (latest?.version ?? 0) + 1;
      await TermsDocument.create({ key, version, locale: "en", title, body, effectiveAt: now, requiresAcceptance: true });
      await writeAuditEvent({ action: "terms.draft_saved", targetType: "terms", targetId: `${key}:${version}`, actorUserId: auth.ctx.userId, result: "success" });
      return NextResponse.json({ ok: true, draftVersion: version });
    }

    // Publish. An unchanged text would only make every agent accept the same words again.
    const published = await TermsDocument.findOne({ key, locale: "en", publishedAt: { $ne: null } }).sort({ version: -1 }).lean();
    if (published && published.title === title && published.body === body) {
      return NextResponse.json({ error: "This text is the same as the published version. Change it first." }, { status: 409 });
    }
    let version: number;
    if (draft) {
      draft.title = title;
      draft.body = body;
      draft.effectiveAt = now;
      draft.publishedAt = now;
      await draft.save();
      version = draft.version;
    } else {
      version = (published?.version ?? 0) + 1;
      await TermsDocument.create({ key, version, locale: "en", title, body, effectiveAt: now, publishedAt: now, requiresAcceptance: true });
    }
    await writeAuditEvent({ action: "terms.published", targetType: "terms", targetId: `${key}:${version}`, actorUserId: auth.ctx.userId, result: "success" });
    return NextResponse.json({ ok: true, version });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Throws away the unpublished draft of one document. The published version is never touched. */
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const parsed = z.object({ key: z.enum(KEYS) }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 422 });
    await tryConnectMongo();
    const { TermsDocument } = await import("@/models");
    const res = await TermsDocument.deleteMany({ key: parsed.data.key, locale: "en", publishedAt: null });
    await writeAuditEvent({ action: "terms.draft_discarded", targetType: "terms", targetId: parsed.data.key, actorUserId: auth.ctx.userId, result: "success" });
    return NextResponse.json({ ok: true, removed: res.deletedCount });
  } catch (error) {
    return handleApiError(error);
  }
}
