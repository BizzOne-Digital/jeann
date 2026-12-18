import { NextRequest, NextResponse } from "next/server";
import { endBuyerRuleFor, issuerLabels, matrixFor } from "@/lib/shipments/document-matrix";
import { z } from "zod";
import { Types } from "mongoose";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import {
  SHIPPING_DOCUMENT_CATALOGUE,
  createRequirementTemplate,
  createShipmentChecklist,
  submitBuyerDocumentRequests,
  approveAndLockChecklist,
} from "@/lib/shipments/checklist-service";

export const runtime = "nodejs";

const createSchema = z.object({
  shipmentLotId: z.string(),
  transactionId: z.string(),
  bankingInstrumentId: z.string().optional(),
  destinationCountry: z.string().optional(),
  destinationPort: z.string().optional(),
  requirementTemplateId: z.string().optional(),
  documentTypes: z.array(z.string()).optional(),
});

const templateSchema = z.object({
  action: z.literal("create_template"),
  name: z.string().min(1),
  documentTypes: z.array(z.string()).min(1),
  destinationCountry: z.string().optional(),
  destinationPort: z.string().optional(),
  transportMode: z.string().optional(),
  incoterm: z.string().optional(),
  notes: z.string().optional(),
});

const buyerInputSchema = z.object({
  action: z.literal("buyer_input"),
  checklistId: z.string(),
  buyerAuthorityNoticeConfirmed: z.boolean(),
  additionalDocumentTypes: z.array(z.string()).optional(),
  customsNotes: z.string().optional(),
});

const lockSchema = z.object({
  action: z.literal("lock"),
  checklistId: z.string(),
});

/** Selectable shipping document types plus active requirement templates. */
export async function GET() {
  try {
    const auth = await requireApiAuth({ permissions: "shipments:read" });
    if ("error" in auth) return auth.error;
    const { tryConnectMongo } = await import("@/lib/db/mongoose");
    await tryConnectMongo();
    const { DocumentRequirementTemplate } = await import("@/models");
    const templates = await DocumentRequirementTemplate.find({ active: true }).sort({ name: 1 }).limit(200).lean();
    return NextResponse.json({
      catalogue: Object.entries(SHIPPING_DOCUMENT_CATALOGUE).map(([type, label]) => {
        const m = matrixFor(type);
        if (!m) return { type, label };
        // The confidentiality and LC notes describe how Finekarts handles the intermediary position: staff only.
        return {
          type,
          label,
          issuedBy: issuerLabels(m),
          timing: m.timing,
          ...(auth.ctx.isInternal ? { lcRequirement: m.lcRequirement, confidentiality: m.confidentiality, endBuyer: endBuyerRuleFor(type) } : {}),
        };
      }),
      templates: templates.map((t) => ({
        id: String(t._id),
        name: t.name,
        documentTypes: t.documentTypes,
        destinationCountry: t.destinationCountry,
        destinationPort: t.destinationPort,
        transportMode: t.transportMode,
        incoterm: t.incoterm,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAuth();
    if ("error" in auth) return auth.error;

    const body = await request.json();

    if (body.action === "buyer_input") {
      const parsed = buyerInputSchema.parse(body);
      // Only staff, or the buyer that owns the transaction of this checklist, may add to it.
      if (!auth.ctx.isInternal) {
        const { ShipmentDocumentChecklist, Transaction } = await import("@/models");
        const found = Types.ObjectId.isValid(parsed.checklistId)
          ? await ShipmentDocumentChecklist.findById(parsed.checklistId).select("transactionId").lean()
          : null;
        const tx = found ? await Transaction.findById(found.transactionId).select("organizationId").lean() : null;
        const ownsIt = Boolean(
          tx &&
            auth.ctx.memberships.some(
              (m) =>
                m.status === "active" &&
                m.organizationId === String(tx.organizationId) &&
                m.roles.some((r: string) => r === "buyer_org_admin" || r === "buyer_member"),
            ),
        );
        if (!ownsIt) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
      const checklist = await submitBuyerDocumentRequests({
        checklistId: parsed.checklistId,
        actorUserId: auth.ctx.userId,
        buyerAuthorityNoticeConfirmed: parsed.buyerAuthorityNoticeConfirmed,
        additionalDocumentTypes: parsed.additionalDocumentTypes,
        customsNotes: parsed.customsNotes,
      });
      return NextResponse.json({ id: String(checklist._id), status: checklist.status });
    }

    if (body.action === "lock") {
      const authApprove = await requireApiAuth({ permissions: "shipments:approve" });
      if ("error" in authApprove) return authApprove.error;
      const parsed = lockSchema.parse(body);
      const checklist = await approveAndLockChecklist({
        checklistId: parsed.checklistId,
        actorUserId: authApprove.ctx.userId,
      });
      return NextResponse.json({ id: String(checklist._id), status: checklist.status });
    }

    const authWrite = await requireApiAuth({ permissions: "shipments:write" });
    if ("error" in authWrite) return authWrite.error;
    if (!authWrite.ctx.isInternal) return NextResponse.json({ error: "Only Finekarts staff can do this." }, { status: 403 });

    if (body.action === "create_template") {
      const t = templateSchema.parse(body);
      const tpl = await createRequirementTemplate({ ...t, actorUserId: authWrite.ctx.userId });
      return NextResponse.json({ id: String(tpl._id) });
    }
    const parsed = createSchema.parse(body);
    const checklist = await createShipmentChecklist({
      ...parsed,
      actorUserId: authWrite.ctx.userId,
    });

    return NextResponse.json({ id: String(checklist._id), version: checklist.version });
  } catch (error) {
    if (error instanceof Error && error.message === "unknown_document_type") {
      return NextResponse.json({ error: "Unknown shipping document type." }, { status: 400 });
    }
    if (error instanceof Error && error.message === "authority_notice_required") {
      return NextResponse.json(
        {
          error:
            "Buyer must confirm destination authority notice before submitting document requests.",
        },
        { status: 400 },
      );
    }
    return handleApiError(error);
  }
}
