import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { loadAgentOrder } from "@/lib/portal/agent-orders";
import { createEndBuyerLink, END_BUYER_LINK_HOURS } from "@/lib/end-buyer/links";
import { getEnv } from "@/lib/config/env";
import { writeAuditEvent } from "@/lib/audit/log";

export const runtime = "nodejs";

async function context(userId: string, id: string, docId: string) {
  const { tx, agentOrganizationId } = await loadAgentOrder(userId, id);
  if (!Types.ObjectId.isValid(docId)) return null;
  const { Document } = await import("@/models");
  const doc = await Document.findOne({ _id: docId, transactionId: tx._id, deletedAt: null, buyerVisible: true, internalOnly: { $ne: true } }).lean();
  return doc ? { tx, doc, agentOrganizationId } : null;
}

/** The agent's own links for this document, with what happened to each (opened, completed, expired). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "agent:access" });
    if ("error" in auth) return auth.error;
    const { id, docId } = await params;
    const ctx = await context(auth.ctx.userId, id, docId);
    if (!ctx) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    const { EndBuyerLink } = await import("@/models");
    const links = await EndBuyerLink.find({ documentId: docId, agentOrganizationId: ctx.agentOrganizationId }).sort({ createdAt: -1 }).limit(20).lean();
    const now = Date.now();
    return NextResponse.json({
      links: links.map((l) => ({
        id: String(l._id),
        createdAt: l.createdAt,
        expiresAt: l.expiresAt,
        purpose: l.purpose ?? "fill",
        status: l.revokedAt ? "revoked" : l.submittedAt ? "completed" : l.expiresAt.getTime() <= now ? "expired" : "waiting",
        submittedAt: l.submittedAt ?? null,
        openCount: l.openCount ?? 0,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Creates a link for the end buyer. It works for 72 hours and is shown once; the agent forwards it. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "agent:access" });
    if ("error" in auth) return auth.error;
    const { id, docId } = await params;
    const ctx = await context(auth.ctx.userId, id, docId);
    if (!ctx) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    const body = (await req.json().catch(() => ({}))) as { purpose?: string };
    const purpose = body.purpose === "sign" ? "sign" : "fill";
    if (ctx.doc.workflowStatus === "signed") return NextResponse.json({ error: "This document has been signed. It can no longer be changed." }, { status: 409 });
    if (purpose === "sign") {
      const { signableVersion } = await import("@/lib/end-buyer/sign-service");
      const { version } = await signableVersion(docId);
      if (!version) return NextResponse.json({ error: "The PSA has not been sent for signature yet, or it is already signed." }, { status: 409 });
    }
    const made = await createEndBuyerLink({
      purpose,
      transactionId: id,
      documentId: docId,
      organizationId: String(ctx.tx.organizationId),
      agentOrganizationId: ctx.agentOrganizationId,
      createdByUserId: auth.ctx.userId,
    });
    await writeAuditEvent({
      action: "end_buyer_link.created",
      targetType: "document",
      targetId: docId,
      actorUserId: auth.ctx.userId,
      result: "success",
      metadata: { transactionId: id, linkId: made.linkId, purpose, hours: END_BUYER_LINK_HOURS },
    });
    const base = getEnv().APP_URL.replace(/\/$/, "");
    return NextResponse.json({ ok: true, url: `${base}/e/${made.token}`, expiresAt: made.expiresAt, hours: END_BUYER_LINK_HOURS });
  } catch (error) {
    return handleApiError(error);
  }
}
