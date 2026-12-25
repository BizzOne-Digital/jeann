import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";
import { auditRequestMeta } from "@/lib/api/request-meta";
import { notifyAdmins } from "@/lib/notifications/service";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { createIntermediaryDocument } from "@/lib/portal/intermediary-document";
import { openRequestFromIntermediaryDeal } from "@/lib/transactions/intermediary-intake";
import { pendingIntermediaryTerms } from "@/lib/terms/intermediary-gate";

/** An agent or broker who has not accepted the current terms cannot submit or reply. */
async function termsBlock(kind: IntermediaryKind, userId: string, orgId: string) {
  const pending = await pendingIntermediaryTerms(kind, userId, orgId);
  if (!pending.length) return null;
  return NextResponse.json(
    { error: "Please accept the current terms and conditions in your portal before you continue.", code: "terms_pending" },
    { status: 403 },
  );
}

/**
 * Agents and brokers are two separate portals with different responsibilities:
 * - agent: acts strictly for one principal (the end buyer) and passes documents between Finekarts and that buyer.
 * - broker: neutral; introduces both the buyer and the supplier and is not a party to the contract.
 * In both cases the end buyer signs, never the intermediary.
 */
export type IntermediaryKind = "agent" | "broker";

/**
 * A stored file read with .lean() comes back as a BSON Binary, and Buffer.from(binary) is an empty buffer, so the download
 * was a 0-byte file. This returns the real bytes from either a Buffer or a Binary.
 */
export function storedFileBytes(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) return value;
  const inner = (value as { buffer?: unknown } | null | undefined)?.buffer;
  if (inner) return Buffer.from(new Uint8Array(inner as ArrayBufferLike));
  return Buffer.from(value as Uint8Array);
}

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXT = [".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg"];

const ROLES: Record<IntermediaryKind, string[]> = {
  agent: ["agent_org_admin", "agent_member"],
  broker: ["broker_org_admin", "broker_member"],
};

const metaSchema = z.object({
  buyerCompanyName: z.string().trim().min(2).max(200),
  buyerContactName: z.string().trim().max(120).optional(),
  buyerEmail: z.string().trim().email().max(254).optional().or(z.literal("")),
  buyerPhone: z.string().trim().max(40).optional(),
  buyerCountry: z.string().trim().max(120).optional(),
  supplierCompanyName: z.string().trim().max(200).optional(),
  supplierContactName: z.string().trim().max(120).optional(),
  productName: z.string().trim().min(2).max(200),
  quantity: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(4000).optional(),
  documentType: z.enum(["loi", "icpo"]),
});

type MembershipLike = { organizationId: string; roles: string[]; status: string };

function organizationIdFor(kind: IntermediaryKind, ctx: { memberships: MembershipLike[] }) {
  const m = ctx.memberships.find(
    (x) => x.status === "active" && x.roles.some((r) => ROLES[kind].includes(r)),
  );
  return m?.organizationId ?? null;
}

export async function listIntermediaryDeals(kind: IntermediaryKind) {
  try {
    const auth = await requireApiAuth({ permissions: `${kind}:access` });
    if ("error" in auth) return auth.error;
    const orgId = organizationIdFor(kind, auth.ctx);
    if (!orgId) return NextResponse.json({ error: `No ${kind} organization.` }, { status: 403 });

    await tryConnectMongo();
    const { AgentDeal } = await import("@/models");
    const items = await AgentDeal.find({ agentOrganizationId: orgId, channel: kind })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return NextResponse.json({
      items: items.map((d) => ({
        id: String(d._id),
        reference: d.reference,
        buyerCompanyName: d.buyerCompanyName,
        supplierCompanyName: d.supplierCompanyName ?? "",
        productName: d.productName,
        documentType: d.documentType,
        filename: d.filename,
        status: d.status,
        createdAt: d.createdAt,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * The agent or broker answers Finekarts' question on a submission. The answer goes back to the same request in the order desk,
 * which waits for the desk again.
 */
export async function replyToIntermediaryDeal(request: NextRequest, kind: IntermediaryKind, dealId: string) {
  try {
    const auth = await requireApiAuth({ permissions: `${kind}:access` });
    if ("error" in auth) return auth.error;
    const orgId = organizationIdFor(kind, auth.ctx);
    if (!orgId) return NextResponse.json({ error: `No ${kind} organization.` }, { status: 403 });
    const blockedReply = await termsBlock(kind, auth.ctx.userId, orgId);
    if (blockedReply) return blockedReply;
    if (!/^[a-f0-9]{24}$/i.test(dealId)) return NextResponse.json({ error: "Submission not found." }, { status: 404 });

    const body = z.object({ message: z.string().trim().min(2).max(4000) }).safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Write your reply first." }, { status: 422 });

    await tryConnectMongo();
    const { AgentDeal, PurchaseRequest } = await import("@/models");
    const deal = await AgentDeal.findOne({ _id: dealId, agentOrganizationId: orgId, channel: kind });
    if (!deal) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
    if (deal.status !== "more_information_required") {
      return NextResponse.json({ error: "Finekarts has not asked for more information on this submission." }, { status: 409 });
    }

    deal.status = "submitted";
    await deal.save();

    const pr = await PurchaseRequest.findOne({ agentDealId: deal._id });
    if (pr) {
      const stamp = new Date().toISOString().slice(0, 10);
      pr.message = [pr.message, `Reply from the ${kind} (${stamp}):\n${body.data.message}`].filter(Boolean).join("\n\n");
      pr.status = "submitted";
      pr.lockedAt = new Date();
      await pr.save();
    }

    const meta = auditRequestMeta(request);
    await writeAuditEvent({
      action: `${kind}_deal.replied`,
      targetType: "agent_deal",
      targetId: deal._id,
      actorUserId: auth.ctx.userId,
      organizationId: orgId,
      ...meta,
    });
    await notifyAdmins({
      type: `${kind}_deal_replied`,
      title: `${kind === "agent" ? "Agent" : "Broker"} replied on ${deal.reference}`,
      body: body.data.message.slice(0, 300),
      href: pr ? `/admin/buyer-requests/${pr._id}` : `/admin/${kind}-deals`,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function submitIntermediaryDeal(request: NextRequest, kind: IntermediaryKind) {
  try {
    const auth = await requireApiAuth({ permissions: `${kind}:access` });
    if ("error" in auth) return auth.error;
    const orgId = organizationIdFor(kind, auth.ctx);
    if (!orgId) return NextResponse.json({ error: `No ${kind} organization.` }, { status: 403 });
    const blockedSubmit = await termsBlock(kind, auth.ctx.userId, orgId);
    if (blockedSubmit) return blockedSubmit;

    const form = await request.formData();
    // "upload": post the LOI or ICPO received from the end buyer. "create": prepare a new one in the portal.
    const mode = form.get("mode") === "create" ? "create" : "upload";
    const file = form.get("file");
    if (mode === "upload") {
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "Attach the buyer's LOI or ICPO file, or choose to create a new one." }, { status: 422 });
      }
      if (file.size > MAX_BYTES) {
        return NextResponse.json({ error: "File is too large (10 MB maximum)." }, { status: 413 });
      }
      const lower = file.name.toLowerCase();
      if (!ALLOWED_EXT.some((ext) => lower.endsWith(ext))) {
        return NextResponse.json({ error: "Upload a PDF, Word document or image." }, { status: 422 });
      }
    }

    const parsed = metaSchema.safeParse(
      Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")),
    );
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please complete the buyer company, product and document type." },
        { status: 422 },
      );
    }
    const data = parsed.data;
    // The product decides the code at the start of the order number (RPO, CPO, RSFO, ...), so it must be one from the list.
    // If no product has a code yet, any name is accepted as before.
    const { listCodedProducts, matchProductByName } = await import("@/lib/products/resolve");
    const matched = await matchProductByName(data.productName);
    if (matched) data.productName = matched.name;
    else if ((await listCodedProducts()).length > 0) {
      return NextResponse.json({ error: "Please choose the product from the list, so the order number carries the right product code." }, { status: 422 });
    }
    if (kind === "broker" && !data.supplierCompanyName?.trim()) {
      return NextResponse.json(
        { error: "A broker introduces both sides. Enter the supplier company as well." },
        { status: 422 },
      );
    }

    await tryConnectMongo();
    const { AgentDeal } = await import("@/models");
    const prefix = kind === "agent" ? "AGD" : "BRD";
    const reference = `${prefix}-${nanoid(8).toUpperCase().replace(/[^A-Z0-9]/g, "X")}`;
    let stored: { filename: string; mimeType: string; size: number; bytes: Buffer };
    if (mode === "create") {
      const made = await createIntermediaryDocument({
        documentType: data.documentType,
        buyerCompanyName: data.buyerCompanyName,
        productName: data.productName,
        quantity: data.quantity,
        reference,
      });
      stored = { filename: made.filename, mimeType: "application/pdf", size: made.bytes.length, bytes: Buffer.from(made.bytes) };
    } else {
      const upload = file as File;
      stored = {
        filename: upload.name.slice(0, 255),
        mimeType: upload.type || "application/octet-stream",
        size: upload.size,
        bytes: Buffer.from(await upload.arrayBuffer()),
      };
    }
    const doc = await AgentDeal.create({
      reference,
      channel: kind,
      agentOrganizationId: orgId,
      submittedByUserId: auth.ctx.userId,
      ...data,
      buyerEmail: data.buyerEmail || undefined,
      supplierCompanyName: kind === "broker" ? data.supplierCompanyName : undefined,
      supplierContactName: kind === "broker" ? data.supplierContactName : undefined,
      filename: stored.filename,
      mimeType: stored.mimeType,
      size: stored.size,
      fileData: stored.bytes,
      source: mode === "create" ? "created" : "uploaded",
    });

    const meta = auditRequestMeta(request);
    await writeAuditEvent({
      action: `${kind}_deal.submitted`,
      targetType: "agent_deal",
      targetId: doc._id,
      actorUserId: auth.ctx.userId,
      organizationId: orgId,
      ...meta,
      metadata: { reference, documentType: data.documentType, source: mode },
    });
    // The submission opens as a request in the Order Desk inbox, next to the buyers' own requests.
    let requestId: string | undefined;
    let buyerAccountCreated = false;
    try {
      const opened = await openRequestFromIntermediaryDeal({
        _id: doc._id,
        reference,
        channel: kind,
        submittedByUserId: auth.ctx.userId,
        ...data,
        buyerEmail: data.buyerEmail || undefined,
      });
      requestId = String(opened.request._id);
      buyerAccountCreated = opened.buyerAccountCreated;
    } catch (err) {
      console.error("Could not open the order desk request for", reference, err);
    }
    await notifyAdmins({
      type: `${kind}_deal_submitted`,
      title: `New ${kind} submission`,
      body: `${reference}: a ${kind} submitted a ${data.documentType.toUpperCase()} for ${data.buyerCompanyName}.${buyerAccountCreated ? " The buyer was added as a new account waiting for verification." : ""}`,
      href: requestId ? `/admin/buyer-requests/${requestId}` : `/admin/${kind}-deals`,
    });

    return NextResponse.json({ ok: true, id: String(doc._id), reference });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * The agent or broker downloads the copy of a document their own organization submitted (the file as it was sent to
 * Finekarts). Only deals of their own organization and their own portal can be downloaded; every download is recorded.
 */
export async function downloadIntermediaryDealFile(kind: IntermediaryKind, id: string) {
  try {
    const auth = await requireApiAuth({ permissions: `${kind}:access` });
    if ("error" in auth) return auth.error;
    const orgId = organizationIdFor(kind, auth.ctx);
    if (!orgId) return NextResponse.json({ error: `No ${kind} organization.` }, { status: 403 });
    const { Types } = await import("mongoose");
    if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });

    await tryConnectMongo();
    const { AgentDeal } = await import("@/models");
    const deal = await AgentDeal.findOne({ _id: id, agentOrganizationId: orgId, channel: kind })
      .select("+fileData filename mimeType reference")
      .lean();
    if (!deal?.fileData) return NextResponse.json({ error: "Not found." }, { status: 404 });

    await writeAuditEvent({
      action: "intermediary_deal.file_downloaded",
      targetType: "agent_deal",
      targetId: id,
      actorUserId: auth.ctx.userId,
      result: "success",
      metadata: { kind, reference: deal.reference },
    });
    const bytes = storedFileBytes(deal.fileData);
    const safeName = String(deal.filename).replace(/[^\w.\- ]+/g, "_");
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": deal.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
