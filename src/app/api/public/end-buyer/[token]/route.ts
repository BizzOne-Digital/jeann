import { NextRequest, NextResponse } from "next/server";
import { resolveEndBuyerLink } from "@/lib/end-buyer/links";
import { runAccountForm } from "@/lib/documents/account-form-service";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { getClientIp } from "@/lib/api/request-meta";
import { writeAuditEvent } from "@/lib/audit/log";
import { notifyAdmins, notifyUser } from "@/lib/notifications/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGES: Record<string, string> = {
  not_found: "This link is not valid. Please ask your agent for a new one.",
  expired: "This link has expired. Please ask your agent for a new one.",
  revoked: "This link is no longer active. Please ask your agent for a new one.",
  already_submitted: "This form has already been completed and sent. Thank you.",
};

function limited(request: NextRequest) {
  const ip = getClientIp(request) ?? "unknown";
  return !checkRateLimit({ key: `end-buyer-link:${ip}`, limit: 60, windowMs: 10 * 60 * 1000 }).allowed;
}

/** Public: the end buyer, with the temporary link and no account, reads the document and sees their red parts. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (limited(request)) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes." }, { status: 429 });
  const { token } = await params;
  const r = await resolveEndBuyerLink(token, { countOpen: true });
  if (!("link" in r) || !r.link) {
    const problem = ("problem" in r && r.problem) || "not_found";
    return NextResponse.json({ error: MESSAGES[problem] }, { status: problem === "already_submitted" ? 410 : 404 });
  }
  const { Document } = await import("@/models");
  const doc = await Document.findById(r.link.documentId).select("title").lean();
  const out = await runAccountForm({
    documentId: String(r.link.documentId),
    organizationId: String(r.link.organizationId),
    kind: "buyer",
    title: doc?.title ?? "Document",
    method: "GET",
  });
  return NextResponse.json({ ...out.json, expiresAt: r.link.expiresAt }, { status: out.status });
}

/** Public: preview, or submit. A submission goes straight to Finekarts and shows in the agent's portal. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (limited(request)) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes." }, { status: 429 });
  const { token } = await params;
  const r = await resolveEndBuyerLink(token);
  if (!("link" in r) || !r.link) {
    const problem = ("problem" in r && r.problem) || "not_found";
    return NextResponse.json({ error: MESSAGES[problem] }, { status: problem === "already_submitted" ? 410 : 404 });
  }
  const link = r.link;
  const body = (await request.json().catch(() => ({}))) as { action?: string; values?: Record<string, unknown> };
  const { Document, Transaction, EndBuyerLink, User, OrganizationMembership } = await import("@/models");
  const doc = await Document.findById(link.documentId).select("title").lean();
  const tx = await Transaction.findById(link.transactionId).select("transactionNumber").lean();
  const out = await runAccountForm({
    documentId: String(link.documentId),
    organizationId: String(link.organizationId),
    kind: "buyer",
    title: doc?.title ?? "Document",
    method: "POST",
    body,
    onSubmitted: async (form) => {
      // Single use: only the first complete submission is accepted.
      const claimed = await EndBuyerLink.updateOne({ _id: link._id, submittedAt: { $exists: false } }, { $set: { submittedAt: new Date() } });
      if (claimed.modifiedCount === 0) return;
      await writeAuditEvent({
        action: "document.form_submitted_by_end_buyer_link",
        targetType: "document",
        targetId: String(link.documentId),
        result: "success",
        metadata: { transactionId: String(link.transactionId), linkId: String(link._id), fields: form.fields.map((f) => f.key) },
      });
      const order = tx?.transactionNumber ?? "an order";
      await notifyAdmins({
        type: "document_form_submitted",
        title: `Order ${order}: the end buyer completed the form for ${doc?.title ?? "a document"}`,
        body: "Submitted through the agent's temporary link.",
        href: `/admin/transactions/${String(link.transactionId)}`,
      });
      const members = await OrganizationMembership.find({ organizationId: link.agentOrganizationId, status: "active", deletedAt: null }).select("userId").lean();
      const users = await User.find({ _id: { $in: members.map((m) => m.userId) }, deletedAt: null, status: "active" }).lean();
      for (const u of users) {
        await notifyUser({
          userId: u._id,
          type: "end_buyer_form_completed",
          title: `Order ${order}: the end buyer completed ${doc?.title ?? "the document"}`,
          body: "It has been sent to Finekarts.",
          href: `/portal/agent/orders/${String(link.transactionId)}`,
          email: { to: u.email, subject: `The end buyer completed their part of order ${order}`, text: `The end buyer completed their part of ${doc?.title ?? "the document"} for order ${order}. It has been sent to Finekarts.\n\nFinekarts Trade Desk` },
        });
      }
    },
  });
  return NextResponse.json(out.json, { status: out.status });
}
