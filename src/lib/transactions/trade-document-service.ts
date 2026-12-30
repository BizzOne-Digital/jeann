import { randomBytes } from "crypto";
import { nanoid } from "nanoid";
import { Types } from "mongoose";
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { getStorageProvider } from "@/lib/storage";
import { checksumBuffer } from "@/lib/files/kyb-upload";
import { writeAuditEvent } from "@/lib/audit/log";
import { isMongoConfigured, tryConnectMongo } from "@/lib/db/mongoose";
import type { TradeDocumentType, TradeDocumentStatus } from "@/models/Document";
import { defaultStepForDocument, stepNumberFor, documentFilename } from "@/lib/transactions/document-steps";
import { advanceForDocumentEvent, loadStepDefs } from "@/lib/transactions/step-service";
import { getPortalNotices } from "@/lib/content/portal-notices-server";
import type { DocumentVersionStatus } from "@/models/DocumentVersion";
import { findPublishedTemplate, seedMissingDefaultTemplates } from "@/lib/contracts/template-service";
import { PLACEHOLDER_LABELS, placeholderValues, renderTemplateLines, renderTemplateRich, wrapLine } from "@/lib/contracts/template-merge";
import { lcDeadlineLabel, missingPsaClauses, normalizeLcDeadlineHours, PROFORMA_DEADLINE_CLAUSE, resolveLcDeadline } from "@/lib/contracts/psa-terms";
import { embedRichFonts, renderRichText } from "@/lib/documents/rich-text-pdf";
import { loadCompanyImage } from "@/lib/documents/signature-image";
import { bankPrefill } from "@/lib/company/bank-details";
import { resolveCompany, type CompanyDoc } from "@/lib/company/company-details";
import { amountInWords } from "@/lib/finance/amount-words";
import { swiftDate } from "@/lib/contracts/lc-dates";
import { DEFAULT_INSPECTION, isPlaceholderText, lcDocumentsBlock, productLine, requiredDocumentsBlock, specificationToBlock } from "@/lib/products/document-fields";
import { loadActiveSpecificationText } from "@/lib/products/specification-service";
import { cleanDocumentDetails, documentPrefillFromDetails } from "@/lib/organizations/document-details";

const TEST_WATERMARK = "TEST DOCUMENT — NOT VALID — FOR SOFTWARE QA ONLY";

export async function createTradeDocument(input: {
  transactionId: string;
  organizationId: string;
  documentType: TradeDocumentType;
  title: string;
  createdByUserId: string;
  buyerVisible?: boolean;
  supplierVisible?: boolean;
  internalOnly?: boolean;
  templateKey?: string;
  templateVersion?: number;
  stepKey?: string;
}) {
  await tryConnectMongo();
  const { Document, Transaction } = await import("@/models");
  let stepKey = input.stepKey;
  if (!stepKey) {
    const t = await Transaction.findById(input.transactionId).select("side").lean();
    const keys = (await loadStepDefs(input.transactionId)).map((st) => st.key);
    stepKey = defaultStepForDocument(input.documentType, t?.side === "supplier" ? "supplier" : "buyer", keys)?.stepKey;
  }
  return Document.create({
    stepKey,
    organizationId: new Types.ObjectId(input.organizationId),
    transactionId: new Types.ObjectId(input.transactionId),
    documentType: input.documentType,
    category: input.documentType,
    title: input.title,
    templateKey: input.templateKey,
    templateVersion: input.templateVersion,
    buyerVisible: input.buyerVisible ?? false,
    supplierVisible: input.supplierVisible ?? false,
    internalOnly: input.internalOnly ?? true,
    workflowStatus: "draft",
    createdByUserId: new Types.ObjectId(input.createdByUserId),
    ownerOrganizationId: new Types.ObjectId(input.organizationId),
    sensitivity: "confidential",
  });
}

/** Commercial-terms prefill for SCO/FCO/PSA/LC wording/proforma. Never includes internal price or cost data. */
export async function buildDocumentPrefill(
  transactionId: string,
  documentType?: string,
): Promise<Record<string, unknown>> {
  if (!documentType || !["sco", "fco", "spa", "proposed_lc_wording", "proforma_invoice", "commercial_invoice", "icpo", "loi"].includes(documentType)) {
    return {};
  }
  const { Transaction, CommercialTerms, Organization } = await import("@/models");
  const tx = await Transaction.findById(transactionId).select("organizationId side sourcePurchaseRequestId linkedTransactionId").lean();
  if (!tx) return {};
  const { ProcurementTerms } = await import("@/models");
  const [commercial, procurement, org] = await Promise.all([
    CommercialTerms.findOne({ transactionId: tx._id }).sort({ version: -1 }).lean(),
    tx.side === "supplier" ? ProcurementTerms.findOne({ transactionId: tx._id }).sort({ version: -1 }).lean() : Promise.resolve(null),
    Organization.findById(tx.organizationId)
      .select("legalName registrationNumber businessAddressLine1 businessAddressCity businessAddressRegion businessAddressPostal country documentDetails")
      .lean(),
  ]);
  // Stage 2 (supplier portal): the terms are the procurement terms, which were copied from the buyer's order,
  // so the supplier documents carry the same product, quantity, ports and conditions as the buyer's ICPO.
  const terms = commercial ?? (procurement
    ? {
        productName: procurement.productName,
        productId: procurement.productId,
        specificationVersionId: procurement.specificationVersionId,
        productOrigin: procurement.productOrigin,
        quantity: procurement.quantity,
        quantityUnit: procurement.quantityUnit,
        currency: procurement.currency,
        unitPrice: procurement.procurementUnitPrice,
        totalEstimatedValue: procurement.procurementTotal,
        incoterm: procurement.incoterm,
        loadingPort: procurement.loadingPort,
        destinationPort: procurement.destinationPlace ?? procurement.namedPortPlace,
        paymentProposal: procurement.paymentProposal,
        shipmentSchedule: procurement.shipmentSchedule,
        packaging: procurement.packaging,
        inspectionCompany: procurement.inspection,
      }
    : null);
  const out: Record<string, unknown> = {
    seller: tx.side === "supplier" ? org?.legalName : "Finekarts",
    buyer: tx.side === "supplier" ? "Finekarts" : org?.legalName,
  };
  const orgAddress = org
    ? [org.businessAddressLine1, org.businessAddressCity, org.businessAddressRegion, org.businessAddressPostal, org.country]
        .filter(Boolean)
        .join(", ")
    : "";
  // Finekarts' own details: what a manager saved on the Company details page, or the standard ones while a box is empty.
  const { CompanyBankDetails } = await import("@/models");
  const companyDoc = (await CompanyBankDetails.findOne({ key: "default" }).lean()) as CompanyDoc | null;
  const co = resolveCompany(companyDoc);
  // Finekarts' own letterhead and party details on every document, whichever side of the order Finekarts is on.
  out.finekartsAddress = co.address;
  out.finekartsCourierAddress = co.courierAddress;
  out.finekartsTelephone = co.telephone;
  out.finekartsEmail = co.email;
  if (tx.side === "supplier") {
    // Finekarts buys from the supplier: Finekarts is the buyer.
    out.buyerAddress = co.address;
    out.buyerTelephone = co.telephone;
    out.buyerEmail = co.email;
    out.buyerContact = co.signatoryName;
    out.buyerSignatory = co.signatoryName;
    out.buyerTitle = co.signatoryTitle;
    out.documentsAddress = co.courierAddress;
    if (orgAddress) out.sellerAddress = orgAddress;
    if (org?.registrationNumber) out.supplierRegNumber = org.registrationNumber;
  } else {
    if (orgAddress) out.buyerAddress = orgAddress;
    if (org?.registrationNumber) out.buyerRegNumber = org.registrationNumber;
    out.sellerAddress = co.address;
    out.sellerContact = co.signatoryName;
    out.sellerRepresentative = co.signatoryName;
    out.sellerTitle = co.signatoryTitle;
    out.sellerTelephone = co.telephone;
    out.sellerEmail = co.email;
    out.documentsAddress = co.courierAddress;
    // Finekarts is the seller on a buyer order, so its own bank details (entered once by a manager) fill the seller bank parts.
    Object.assign(out, bankPrefill(companyDoc));
  }
  // Details the organization entered in its own portal fill the contact, signatory, consignee and bank parts.
  // Nothing that is already set above is overwritten, and staff can still correct any field by hand.
  const fromPortal = documentPrefillFromDetails(
    cleanDocumentDetails(tx.side === "supplier" ? "supplier" : "buyer", org?.documentDetails as Record<string, unknown> | undefined),
    tx.side === "supplier",
  );
  for (const [k, v] of Object.entries(fromPortal)) if (out[k] === undefined) out[k] = v;
  // Stage 2 (client, 2026-11-28): Finekarts Incorporated is the buyer on every supplier order, and the buyer of the
  // buyer order is named as the consignee on the supplier's PSA and ICPO.
  if (tx.side === "supplier" && tx.linkedTransactionId) {
    const linked = await Transaction.findById(tx.linkedTransactionId).select("organizationId").lean();
    const endBuyer = linked
      ? await Organization.findById(linked.organizationId)
          .select("legalName businessAddressLine1 businessAddressCity businessAddressRegion businessAddressPostal country documentDetails")
          .lean()
      : null;
    if (endBuyer) {
      const d = cleanDocumentDetails("buyer", endBuyer.documentDetails as Record<string, unknown> | undefined) as Record<string, string | undefined>;
      const addr = [endBuyer.businessAddressLine1, endBuyer.businessAddressCity, endBuyer.businessAddressRegion, endBuyer.businessAddressPostal, endBuyer.country].filter(Boolean).join(", ");
      out.consigneeCompany = d.consigneeCompany || endBuyer.legalName;
      if (d.consigneeContact) out.consigneeContact = d.consigneeContact;
      const ca = d.consigneeAddress || addr;
      if (ca) out.consigneeAddress = ca;
      if (d.consigneeEmail) out.consigneeEmail = d.consigneeEmail;
      if (d.consigneePhone) out.consigneePhone = d.consigneePhone;
      if (d.consigneeVat) out.consigneeVat = d.consigneeVat;
    }
  }
  out.etaDays = "30-45";

  // Finekarts' own corporation number comes from the admin settings; the buyer's ICPO reference is the
  // reference of the purchase request the order was opened from. Both used to be left red.
  const { SiteSettings, PurchaseRequest } = await import("@/models");
  const site = await SiteSettings.findOne({ key: "default" }).select("corporationNumber").lean();
  const corporationNumber = co.corporationNumber || site?.corporationNumber;
  if (corporationNumber) {
    out.sellerRegNumber = corporationNumber;
    out.finekartsRegNumber = corporationNumber;
  }
  if (co.businessNumber) out.finekartsBusinessNumber = co.businessNumber;
  if (co.federalTaxId) out.finekartsFederalTaxId = co.federalTaxId;
  // On the supplier order the ICPO is the buyer's ICPO: its reference and specification come from the linked buyer order.
  let icpoSourceId = tx.sourcePurchaseRequestId;
  if (!icpoSourceId && tx.side === "supplier" && tx.linkedTransactionId) {
    icpoSourceId = (await Transaction.findById(tx.linkedTransactionId).select("sourcePurchaseRequestId").lean())?.sourcePurchaseRequestId;
  }
  if (icpoSourceId) {
    const source = await PurchaseRequest.findById(icpoSourceId).select("reference").lean();
    if (source?.reference) out.icpoRef = source.reference;
  }
  if (terms) {
    Object.assign(out, {
      product: terms.productName,
      quantity: terms.quantity ? String(terms.quantity) + " " + terms.quantityUnit : undefined,
      unitPrice: Number(String(terms.unitPrice ?? 0)) > 0 ? String(terms.currency) + " " + String(terms.unitPrice) : undefined,
      totalValue: Number(String(terms.totalEstimatedValue ?? 0)) > 0 ? String(terms.currency) + " " + String(terms.totalEstimatedValue) : undefined,
      incoterm: terms.incoterm,
      loadingPort: terms.loadingPort,
      destinationPort: terms.destinationPort,
      paymentTerms: terms.paymentProposal,
      shipmentSchedule: terms.shipmentSchedule,
      packaging: terms.packaging,
      inspection: terms.inspectionCompany,
    });
  }

  // The documents the seller must present are worded for whoever the seller is on this order.
  const seller: "finekarts" | "supplier" = tx.side === "supplier" ? "supplier" : "finekarts";

  // Product-driven lines: they follow the product on the order, so changing the product changes them
  // and the document stays bank-compliant.
  const { Product, ProductSpecificationVersion, PackagingType } = await import("@/models");
  const productRef = terms?.productId ?? (await Transaction.findById(transactionId).select("productId").lean())?.productId;
  const product = productRef
    ? await Product.findOne({ _id: productRef, deletedAt: null })
        .select("name gradeSummary hsCode originOptions inspectionOptions packagingOptionIds documentCategories")
        .lean()
    : null;
  if (product) {
    const rawGrade = product.gradeSummary as string | undefined;
    const grade = isPlaceholderText(rawGrade) ? undefined : rawGrade;
    out.product = terms?.productName ?? product.name;
    const line = productLine(String(out.product), grade);
    if (line) out.productLine = line;
    if (grade) out.productGrade = grade;
    if (product.hsCode) out.hsCode = product.hsCode;

    let specText = "";
    if (terms?.specificationVersionId) {
      const pinned = await ProductSpecificationVersion.findById(terms.specificationVersionId).lean();
      if (pinned && String(pinned.productId) === String(product._id)) {
        specText = Object.entries((pinned.fields ?? {}) as Record<string, unknown>)
          .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "")
          .map(([k, v]) => (/^Note \d+$/.test(k) ? String(v) : k + ": " + String(v)))
          .join("\n");
      }
    }
    if (!specText) specText = await loadActiveSpecificationText(product._id);
    if (specText) out.specificationBlock = specificationToBlock(specText);

    if (!out.origin) {
      const catalogueOrigins = ((product.originOptions ?? []) as string[]).filter((o) => !isPlaceholderText(o));
      const origin = (isPlaceholderText(terms?.productOrigin) ? "" : terms?.productOrigin) || catalogueOrigins.join(" / ");
      if (origin) out.origin = origin;
    }
    if (!out.packaging && (product.packagingOptionIds ?? []).length) {
      const names = await PackagingType.find({ _id: { $in: product.packagingOptionIds }, status: "active", deletedAt: null })
        .select("name")
        .lean();
      if (names.length) out.packaging = names.map((n: { name: string }) => n.name).join(" / ");
    }
    if (!out.inspection) out.inspection = (product.inspectionOptions ?? []).join(", ") || DEFAULT_INSPECTION;
    const docLabels = ((product.documentCategories ?? []) as { label: string; required?: boolean }[])
      .filter((d) => d.required !== false)
      .map((d) => d.label);
    out.requiredDocuments = requiredDocumentsBlock(docLabels, String(out.incoterm ?? terms?.incoterm ?? ""), seller);
    out.lcDocuments = lcDocumentsBlock(docLabels, String(out.incoterm ?? terms?.incoterm ?? ""), seller);
  } else {
    if (!out.inspection) out.inspection = DEFAULT_INSPECTION;
    const incoterm = String(out.incoterm ?? terms?.incoterm ?? "");
    out.requiredDocuments = requiredDocumentsBlock([], incoterm, seller);
    out.lcDocuments = lcDocumentsBlock([], incoterm, seller);
  }

  // The specification comes from the product. When the product has none, it is imported from the
  // buyer's ICPO (the specification written on the order request).
  if (!out.specificationBlock) {
    const sourceId = icpoSourceId;
    if (sourceId) {
      const { PurchaseRequest } = await import("@/models");
      const request = await PurchaseRequest.findById(sourceId).select("requestedSpecification").lean();
      if (request?.requestedSpecification?.trim()) out.specificationBlock = specificationToBlock(request.requestedSpecification);
    }
  }

  // The LC wording fills in from the LC details the buyer recorded on the Banking tab. If something
  // is wrong, admin corrects it by hand in the form.
  if (documentType === "proposed_lc_wording") {
    const { BankingInstrumentRecord } = await import("@/models");
    const lc = await BankingInstrumentRecord.findOne({ transactionId }).lean();
    if (lc) {
      if (lc.lcNumber) out.lcNumber = lc.lcNumber;
      const issued = swiftDate(lc.issueDate);
      if (issued) out.lcIssueDate = issued;
      const expiry = swiftDate(lc.expiryDate);
      if (expiry) out.lcExpiryDate = expiry;
      if (lc.advisingBankCountry) out.lcExpiryCountry = lc.advisingBankCountry;
    }
  }

  // References that tie the documents of one order together, and the figures in words.
  const txNumber = (await Transaction.findById(transactionId).select("transactionNumber").lean())?.transactionNumber;
  if (txNumber) {
    out.psaRef = txNumber;
    out.proformaNumber = txNumber + "-PI";
    // The Commercial Invoice is a separate document from the Proforma Invoice and has its own number.
    out.commercialInvoiceNumber = txNumber + "-CI";
  }
  if (typeof out.productLine === "string") out.productLineUpper = out.productLine.toUpperCase();
  if (terms?.totalEstimatedValue) {
    const words = amountInWords(String(terms.totalEstimatedValue), String(terms.currency ?? "USD"));
    if (words) out.amountInWords = words;
  }
  return out;
}

/**
 * The full wording of a document as it would be generated now: the published template (or the built-in one) with this
 * transaction's details filled in (unfilled fields are red [[LABELS]]). Staff load it, edit it freely and generate the
 * document from the edited text. When the latest version was already edited, that edited wording is returned.
 */
export async function loadDocumentWording(documentId: string, extra: Record<string, unknown> = {}): Promise<{ wording: string; edited: boolean } | null> {
  await tryConnectMongo();
  const { Document, DocumentVersion, Transaction } = await import("@/models");
  const doc = await Document.findById(documentId).lean();
  if (!doc || doc.deletedAt) return null;
  const latest = await DocumentVersion.findOne({ documentId: doc._id }).sort({ version: -1 }).select("structuredData").lean();
  const saved = (latest?.structuredData ?? {}) as Record<string, unknown>;
  if (saved._wordingEdited && typeof saved._templateRich === "string") return { wording: saved._templateRich, edited: true };
  const tx = doc.transactionId ? await Transaction.findById(doc.transactionId).select("side transactionNumber").lean() : null;
  const side = tx?.side === "supplier" ? "supplier" : "buyer";
  const prefill = doc.transactionId ? await buildDocumentPrefill(String(doc.transactionId), doc.documentType) : {};
  const data: Record<string, unknown> = { ...prefill };
  for (const [k, v] of Object.entries({ ...Object.fromEntries(Object.entries(saved).filter(([k]) => !k.startsWith("_"))), ...extra })) {
    if (v !== undefined && v !== null && v !== "") data[k] = v;
  }
  const template = await findPublishedTemplate(doc.documentType, side);
  if (!template) return { wording: "", edited: false };
  const values = placeholderValues(data, { transactionNumber: tx?.transactionNumber ?? "" });
  if (!values.buyerSignature) values.buyerSignature = side === "supplier" ? "[signature]" : "____________________";
  return { wording: renderTemplateRich(template.bodyBlocks, values), edited: false };
}

/**
 * The skeleton of a document for the fill-in form inside a workflow step: the template's blocks, the values already known
 * for this transaction (prefilled, or saved on the last version) and the label of each field. When no template has been
 * published yet, the standard ones are loaded first, so the form is never empty.
 */
export async function loadDocumentForm(transactionId: string, documentType: string) {
  await tryConnectMongo();
  const { Transaction, Document, DocumentVersion } = await import("@/models");
  const tx = await Transaction.findById(transactionId).select("side transactionNumber").lean();
  if (!tx) return null;
  const side = tx.side === "supplier" ? "supplier" : "buyer";
  let template = await findPublishedTemplate(documentType, side);
  let loadedDefaults = false;
  if (!template) {
    await seedMissingDefaultTemplates();
    template = await findPublishedTemplate(documentType, side);
    loadedDefaults = Boolean(template);
  }
  if (!template) return { templateMissing: true as const, documentType, side };
  const existing = await Document.findOne({ transactionId: tx._id, documentType, deletedAt: null }).sort({ createdAt: -1 }).lean();
  const latest = existing ? await DocumentVersion.findOne({ documentId: existing._id }).sort({ version: -1 }).select("structuredData").lean() : null;
  const saved = (latest?.structuredData ?? {}) as Record<string, unknown>;
  const prefill = await buildDocumentPrefill(transactionId, documentType);
  const data: Record<string, unknown> = { ...prefill };
  for (const [k, v] of Object.entries(saved)) {
    if (!k.startsWith("_") && v !== undefined && v !== null && v !== "") data[k] = v;
  }
  const values = placeholderValues(data, { transactionNumber: tx.transactionNumber ?? "" });
  if (!values.buyerSignature) values.buyerSignature = side === "supplier" ? "[signature]" : "____________________";
  return {
    templateMissing: false as const,
    documentType,
    side,
    loadedDefaults,
    templateKey: template.key,
    templateVersion: template.version,
    blocks: template.bodyBlocks.map((b, i) => ({ type: b.type, content: b.content, order: b.order ?? i })),
    values,
    labels: PLACEHOLDER_LABELS,
    documentId: existing ? String(existing._id) : undefined,
  };
}

/** Approval produces a clean (non-draft) PDF version so the version that is sent carries no DRAFT stamp. */
async function createCleanApprovedVersion(documentId: string, draftVersionId: string, actorUserId: string) {
  const { Document, DocumentVersion, Transaction } = await import("@/models");
  const draft = await DocumentVersion.findById(draftVersionId);
  const doc = await Document.findById(documentId);
  if (!draft || !doc || draft.watermarkPolicy !== "draft" || !draft.structuredData) return null;
  const sd = { ...(draft.structuredData as Record<string, unknown>) };
  const clauses = Array.isArray(sd._clauseTexts) ? (sd._clauseTexts as string[]) : [];
  const tx = doc.transactionId
    ? await Transaction.findById(doc.transactionId).select("side transactionNumber").lean()
    : null;
  const side = tx?.side === "supplier" ? "supplier" : "buyer";
  const stepKeys = doc.transactionId ? (await loadStepDefs(doc.transactionId)).map((st) => st.key) : undefined;
  const stepNumber = stepNumberFor(doc.stepKey, side, stepKeys);
  const latest = await DocumentVersion.findOne({ documentId: doc._id }).sort({ version: -1 }).select("version").lean();
  const version = (latest?.version ?? draft.version) + 1;
  const bytes = await buildPdf({
    title: doc.title,
    transactionNumber: tx?.transactionNumber ?? "",
    documentType: doc.documentType ?? "document",
    stepNumber,
    version,
    isDraft: false,
    structuredData: sd,
    clauseTexts: clauses,
  });
  const buffer = Buffer.from(bytes);
  const name = documentFilename({
    transactionNumber: tx?.transactionNumber,
    stepNumber,
    documentType: doc.documentType,
    version,
  });
  const storageKey = `trade/${doc.organizationId}/${doc.transactionId}/${doc._id}/v${version}-${nanoid(12)}`;
  await getStorageProvider().putPrivate({ key: storageKey, body: buffer, mimeType: "application/pdf", filename: name });
  const clean = await DocumentVersion.create({
    documentId: doc._id,
    version,
    storageKey,
    checksum: checksumBuffer(buffer),
    mimeType: "application/pdf",
    size: buffer.length,
    originalFilename: name,
    uploadedBy: new Types.ObjectId(actorUserId),
    status: "approved",
    watermarkPolicy: "none",
    locked: true,
    structuredData: sd,
    selectedClauseIds: [],
  });
  draft.status = "superseded";
  draft.supersededAt = new Date();
  await draft.save();
  doc.currentVersionId = clean._id;
  await doc.save();
  return clean;
}

export async function generateDocumentPdf(input: {
  documentId: string;
  actorUserId: string;
  structuredData: Record<string, unknown>;
  clauseTexts?: string[];
  isDraft?: boolean;
  transactionNumber?: string;
  documentType?: string;
  /** PSA and Proforma: hours the buyer has to submit the LC. Saved on the transaction so both documents agree. */
  lcDeadlineHours?: number;
  /** Count the deadline in business hours (for example 48 business hours). */
  lcDeadlineBusinessHours?: boolean;
  /**
   * The full wording of the document, edited by staff for this transaction only (client, 2026-11-28: every order can
   * have different terms, agreed with the end buyer). When set it replaces the template wording; the template is not changed.
   */
  wordingOverride?: string;
}) {
  await tryConnectMongo();
  const { Document, DocumentVersion, Transaction } = await import("@/models");
  const doc = await Document.findById(input.documentId);
  if (!doc || doc.deletedAt) throw new Error("document_not_found");
  const txForStep = doc.transactionId
    ? await Transaction.findById(doc.transactionId).select("side transactionNumber").lean()
    : null;
  const side = txForStep?.side === "supplier" ? "supplier" : "buyer";
  const stepKeys = doc.transactionId ? (await loadStepDefs(doc.transactionId)).map((st) => st.key) : undefined;
  if (!doc.stepKey) {
    const def = defaultStepForDocument(doc.documentType, side, stepKeys);
    if (def) doc.stepKey = def.stepKey;
  }
  const stepNumber = stepNumberFor(doc.stepKey, side, stepKeys);
  const txNumber = input.transactionNumber ?? txForStep?.transactionNumber ?? "";

  const latest = await DocumentVersion.findOne({ documentId: doc._id })
    .sort({ version: -1 })
    .lean();
  const version = latest ? latest.version + 1 : 1;

  const prefill = doc.transactionId ? await buildDocumentPrefill(String(doc.transactionId), doc.documentType) : {};
  const structuredData: Record<string, unknown> = { ...prefill };
  for (const [k, v] of Object.entries(input.structuredData)) {
    if (v !== undefined && v !== null && v !== "") structuredData[k] = v;
  }
  structuredData._clauseTexts = input.clauseTexts ?? [];
  structuredData._side = side;
  if ((doc.documentType === "spa" || (doc.documentType === "proforma_invoice" && side === "buyer")) && doc.transactionId) {
    const set: Record<string, unknown> = {};
    if (input.lcDeadlineHours !== undefined) set.lcDeadlineHours = normalizeLcDeadlineHours(input.lcDeadlineHours);
    if (input.lcDeadlineBusinessHours !== undefined) set.lcDeadlineBusinessHours = input.lcDeadlineBusinessHours;
    if (Object.keys(set).length) await Transaction.updateOne({ _id: doc.transactionId }, { $set: set });
    const saved = await Transaction.findById(doc.transactionId).select("lcDeadlineHours lcDeadlineBusinessHours").lean();
    const deadline = resolveLcDeadline(saved);
    structuredData._lcDeadlineHours = deadline.hours;
    structuredData._lcDeadlineLabel = lcDeadlineLabel(deadline.hours, deadline.business);
  }

  // Use the published admin template for this document type when one exists; otherwise built-in layout.
  const template = await findPublishedTemplate(doc.documentType, side);
  if (template) {
    const fieldValues = placeholderValues(
      structuredData._lcDeadlineLabel !== undefined
        ? { ...structuredData, lcDeadlineHours: structuredData._lcDeadlineLabel }
        : structuredData,
      { transactionNumber: txNumber },
    );
    // Finekarts signs as the buyer on the supplier side; on the buyer side the customer signs by hand.
    if (!fieldValues.buyerSignature) fieldValues.buyerSignature = side === "supplier" ? "[signature]" : "____________________";
    structuredData._templateLines = renderTemplateLines(template.bodyBlocks, fieldValues);
    structuredData._templateRich = renderTemplateRich(template.bodyBlocks, fieldValues);
    structuredData._templateKey = template.key;
    structuredData._templateVersion = template.version;
    doc.templateKey = template.key;
    doc.templateVersion = template.version;
  }

  if (input.wordingOverride?.trim()) {
    structuredData._templateRich = input.wordingOverride;
    structuredData._templateLines = input.wordingOverride.split(/\r?\n/);
    structuredData._wordingEdited = true;
  }

  const pdfBytes = await buildPdf({
    title: doc.title,
    transactionNumber: txNumber,
    documentType: doc.documentType ?? input.documentType ?? "document",
    stepNumber,
    version,
    isDraft: input.isDraft ?? true,
    structuredData,
    clauseTexts: input.clauseTexts ?? [],
  });

  const buffer = Buffer.from(pdfBytes);
  const pdfName = documentFilename({
    transactionNumber: txNumber,
    stepNumber,
    documentType: doc.documentType,
    version,
  });
  const storageKey = `trade/${doc.organizationId}/${doc.transactionId}/${doc._id}/v${version}-${nanoid(12)}`;
  const storage = getStorageProvider();
  await storage.putPrivate({
    key: storageKey,
    body: buffer,
    mimeType: "application/pdf",
    filename: pdfName,
  });

  const versionDoc = await DocumentVersion.create({
    documentId: doc._id,
    version,
    storageKey,
    checksum: checksumBuffer(buffer),
    mimeType: "application/pdf",
    size: buffer.length,
    originalFilename: pdfName,
    uploadedBy: new Types.ObjectId(input.actorUserId),
    status: "draft",
    watermarkPolicy: input.isDraft ? "draft" : "none",
    locked: false,
    structuredData,
    selectedClauseIds: [],
  });

  doc.currentVersionId = versionDoc._id;
  doc.workflowStatus = "draft";
  await doc.save();

  if (doc.transactionId) {
    await advanceForDocumentEvent({
      transactionId: String(doc.transactionId),
      documentType: doc.documentType,
      event: "created",
      actorUserId: input.actorUserId,
    });
  }

  return { document: doc, version: versionDoc };
}

async function buildPdf(input: {
  title: string;
  transactionNumber: string;
  documentType: string;
  stepNumber?: number;
  version: number;
  isDraft: boolean;
  structuredData: Record<string, unknown>;
  clauseTexts: string[];
}): Promise<Uint8Array> {
  // The PSA is signed by the other party first: the Finekarts signature and stamp are added only afterwards
  // (on the counter-signature page), so the PSA sent for signature never carries them.
  const printCompanySignature = !input.isDraft && input.documentType !== "spa";
  const pdf = await PDFDocument.create();
  pdf.setTitle(input.title);
  pdf.setSubject(
    `${input.transactionNumber} | Step ${input.stepNumber ?? "-"} | ${input.documentType} | v${input.version}`,
  );
  pdf.setKeywords([input.transactionNumber, input.documentType, `step-${input.stepNumber ?? 0}`]);
  let page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let y = 800;
  // The preloaded Finekarts signature prints on final (approved) documents only, never on drafts.
  let signature: Awaited<ReturnType<typeof pdf.embedPng>> | undefined;
  let seal: Awaited<ReturnType<typeof pdf.embedPng>> | undefined;
  if (printCompanySignature) {
    const sigPng = await loadCompanyImage("signature");
    if (sigPng) signature = await pdf.embedPng(sigPng);
    const sealPng = await loadCompanyImage("seal");
    if (sealPng) seal = await pdf.embedPng(sealPng);
  }
  const templateLines = Array.isArray(input.structuredData._templateLines)
    ? (input.structuredData._templateLines as unknown[]).map(String)
    : null;

  const draw = (text: string, size = 10, useBold = false) => {
    if (y < 60) {
      if (!templateLines) return;
      page = pdf.addPage([595, 842]);
      y = 800;
    }
    page.drawText(text.slice(0, 90), {
      x: 50,
      y,
      size,
      font: useBold ? bold : font,
      color: rgb(0.1, 0.1, 0.2),
    });
    y -= size + 4;
  };

  if (input.isDraft || process.env.NODE_ENV !== "production") {
    draw(TEST_WATERMARK, 12, true);
    y -= 8;
  }

  draw(input.title, 16, true);
  draw(`Transaction: ${input.transactionNumber}`);
  draw(`Document type: ${input.documentType} — Step ${input.stepNumber ?? "-"} — Version ${input.version}`);
  draw(`Generated: ${new Date().toISOString().slice(0, 10)}`);
  y -= 8;

  if (templateLines && typeof input.structuredData._templateRich === "string") {
    // Template text keeps its formatting (headings, bold, bullets, alignment, page breaks).
    const rendered = renderRichText(pdf, await embedRichFonts(pdf), input.structuredData._templateRich, { page, y }, { signature, seal });
    page = rendered.page;
    y = rendered.y;
  } else if (templateLines) {
    for (const line of templateLines) for (const part of wrapLine(line)) draw(part, 10);
  }

  for (const [key, value] of Object.entries(input.structuredData)) {
    if (templateLines) break;
    if (key.startsWith("_")) continue;
    if (value === undefined || value === null || value === "") continue;
    draw(`${key}: ${String(value)}`);
  }

  if (input.documentType === "icpo") {
    // The note is edited in the admin (Warnings & Notices); it prints once, unless the wording already contains it.
    const specificationNote = (await getPortalNotices()).icpo_specification_note;
    const marker = specificationNote.slice(0, 40);
    if (!(templateLines ?? []).some((line) => line.includes("Indicative commercial specifications only") || line.includes(marker))) {
      y -= 6;
      for (const part of wrapLine(specificationNote)) draw(part, 9, true);
    }
  }

  // Every PSA states the LC deadline, the amendment rule and how it is executed, so they are part of
  // the contract and not only shown on the portal.
  // On the supplier portal the supplier decides the seller's terms, so Finekarts does not add clauses to the supplier's PSA.
  if (input.documentType === "spa" && input.structuredData._side !== "supplier") {
    const present = [...(templateLines ?? []), ...input.clauseTexts];
    const missing = missingPsaClauses(
      present,
      String(input.structuredData._lcDeadlineLabel ?? normalizeLcDeadlineHours(input.structuredData._lcDeadlineHours)),
    );
    if (missing.length) {
      if (y < 260) {
        page = pdf.addPage([595, 842]);
        y = 800;
      }
      y -= 8;
      draw("Terms of this PSA:", 11, true);
      for (const clause of missing) {
        for (const part of wrapLine(clause)) draw(part, 9);
        y -= 4;
      }
    }
  }

  // The Proforma Invoice states the same LC deadline as the PSA, so the two documents agree.
  if (input.documentType === "proforma_invoice" && input.structuredData._side !== "supplier") {
    const present = [...(templateLines ?? []), ...input.clauseTexts];
    if (!present.join("\n").includes(PROFORMA_DEADLINE_CLAUSE.marker)) {
      if (y < 200) {
        page = pdf.addPage([595, 842]);
        y = 800;
      }
      y -= 8;
      draw("Deadline:", 11, true);
      const label = String(input.structuredData._lcDeadlineLabel ?? normalizeLcDeadlineHours(input.structuredData._lcDeadlineHours));
      for (const part of wrapLine(PROFORMA_DEADLINE_CLAUSE.text(label))) draw(part, 9);
      y -= 4;
    }
  }

  if (input.clauseTexts.length) {
    y -= 8;
    draw("Clauses:", 11, true);
    // Clause text may use the editor formatting (bold, headings, bullets, alignment, page breaks).
    const rendered = renderRichText(pdf, await embedRichFonts(pdf), input.clauseTexts.join("\n"), { page, y }, { signature, seal });
    page = rendered.page;
    y = rendered.y;
  }

  if (input.isDraft) {
    page.drawText("DRAFT", {
      x: 250,
      y: 400,
      size: 48,
      font: bold,
      color: rgb(0.85, 0.85, 0.85),
      rotate: degrees(45),
    });
  }

  return pdf.save();
}

export async function submitDocumentRevision(input: {
  documentId: string;
  versionId: string;
  actorUserId: string;
}) {
  await tryConnectMongo();
  const { Document, DocumentVersion } = await import("@/models");
  const version = await DocumentVersion.findOne({
    _id: input.versionId,
    documentId: input.documentId,
    status: "draft",
    locked: false,
  });
  if (!version) throw new Error("version_not_editable");

  version.status = "submitted";
  version.submittedAt = new Date();
  version.submittedByUserId = new Types.ObjectId(input.actorUserId);
  version.locked = true;
  await version.save();

  await Document.updateOne(
    { _id: input.documentId },
    { $set: { workflowStatus: "under_review" } },
  );
  const submittedDoc = await Document.findById(input.documentId).select("transactionId documentType").lean();
  if (submittedDoc?.transactionId) {
    await advanceForDocumentEvent({
      transactionId: String(submittedDoc.transactionId),
      documentType: submittedDoc.documentType,
      event: "submitted",
      actorUserId: input.actorUserId,
    });
  }

  return version;
}

export async function reviewDocumentRevision(input: {
  documentId: string;
  versionId: string;
  reviewerUserId: string;
  decision: "approved" | "changes_requested" | "rejected";
  comments?: string;
}) {
  await tryConnectMongo();
  const { Document, DocumentVersion, DocumentReview } = await import("@/models");

  const version = await DocumentVersion.findOne({
    _id: input.versionId,
    documentId: input.documentId,
  });
  if (!version) throw new Error("version_not_found");
  if (version.status !== "submitted") throw new Error("version_not_submitted");

  if (input.decision === "changes_requested" && !input.comments?.trim()) {
    throw new Error("comment_required");
  }

  const statusMap: Record<string, DocumentVersionStatus> = {
    approved: "approved",
    changes_requested: "changes_requested",
    rejected: "rejected",
  };

  version.status = statusMap[input.decision];
  if (input.decision === "approved") version.locked = true;
  await version.save();

  await DocumentReview.create({
    documentVersionId: version._id,
    reviewerUserId: new Types.ObjectId(input.reviewerUserId),
    decision: input.decision,
    reason: input.comments,
  });

  const docStatusMap: Record<string, TradeDocumentStatus> = {
    approved: "approved",
    changes_requested: "changes_requested",
    rejected: "archived",
  };

  await Document.updateOne(
    { _id: input.documentId },
    { $set: { workflowStatus: docStatusMap[input.decision] } },
  );
  let cleanVersionId: string | undefined;
  if (input.decision === "approved") {
    const clean = await createCleanApprovedVersion(input.documentId, String(version._id), input.reviewerUserId);
    if (clean) cleanVersionId = String(clean._id);
    const reviewedDoc = await Document.findById(input.documentId).select("transactionId documentType").lean();
    if (reviewedDoc?.transactionId) {
      await advanceForDocumentEvent({
        transactionId: String(reviewedDoc.transactionId),
        documentType: reviewedDoc.documentType,
        event: "approved",
        actorUserId: input.reviewerUserId,
      });
    }
  }

  return Object.assign(version, { cleanVersionId });
}

export async function sendDocumentToBuyer(input: {
  documentId: string;
  versionId: string;
  actorUserId: string;
}) {
  await tryConnectMongo();
  const { Document, DocumentVersion, Transaction } = await import("@/models");
  const version = await DocumentVersion.findOne({
    _id: input.versionId,
    documentId: input.documentId,
    status: "approved",
  });
  if (!version) throw new Error("version_not_approved");
  const docRow = await Document.findById(input.documentId).select("transactionId").lean();
  const sendTx = docRow?.transactionId
    ? await Transaction.findById(docRow.transactionId).select("side").lean()
    : null;
  const toSupplier = sendTx?.side === "supplier";

  version.status = "sent";
  version.locked = true;
  await version.save();

  await Document.updateOne(
    { _id: input.documentId },
    {
      $set: toSupplier
        ? { workflowStatus: "sent", supplierVisible: true, internalOnly: false, currentVersionId: version._id }
        : { workflowStatus: "sent", buyerVisible: true, internalOnly: false, currentVersionId: version._id },
    },
  );

  const sentDoc = await Document.findById(input.documentId).select("transactionId documentType").lean();
  if (sentDoc?.transactionId) {
    // The PSA went to the buyer or to the supplier: the 24 hour reminder and the 48 hour deadline start now.
    if (sentDoc.documentType === "spa") {
      const { startPsaReminder } = await import("@/lib/transactions/psa-reminders");
      await startPsaReminder({ documentId: input.documentId, transactionId: String(sentDoc.transactionId) });
    }
    await advanceForDocumentEvent({
      transactionId: String(sentDoc.transactionId),
      documentType: sentDoc.documentType,
      event: "sent",
      actorUserId: input.actorUserId,
    });
  }

  await writeAuditEvent({
    action: "document.sent",
    targetType: "document",
    targetId: input.documentId,
    actorUserId: input.actorUserId,
    metadata: { versionId: input.versionId },
  });

  return version;
}

/**
 * Process, as the client drew it: the PSA and the LC wording go to the buyer first. The buyer signs and
 * stamps the PSA, attaches the director's passport and returns it. Finekarts signs and stamps it and attaches
 * its own passport: from that moment the PSA is a contract. Finekarts then sends the buyer a copy of the
 * contract together with the Proforma Invoice (see CONTRACT_COPY_COMPANION_TYPES).
 */
export const PSA_COMPANION_TYPES = ["proposed_lc_wording"] as const;

/** Sent to the buyer together with the copy of the signed contract, after both parties have signed. */
export const CONTRACT_COPY_COMPANION_TYPES = ["proforma_invoice"] as const;

/**
 * The LC wording is sent to the other party at the same time as the PSA.
 * A companion that has an approved version is sent now. A companion that is not approved yet
 * is not blocked: it is reported back so staff can finish it and send it, and mistakes can still be
 * corrected by creating a new version of any of the documents.
 */
export async function sendPsaCompanions(input: { transactionId: string; actorUserId: string }) {
  return sendApprovedCompanions(PSA_COMPANION_TYPES, input);
}

/**
 * Called when Finekarts has counter-signed the PSA (the contract is now executed): the Proforma Invoice
 * goes to the buyer together with the copy of the signed contract, which the buyer already sees as the
 * document's latest signed version.
 */
export async function sendProformaWithSignedContract(input: { transactionId: string; actorUserId: string }) {
  return sendApprovedCompanions(CONTRACT_COPY_COMPANION_TYPES, input);
}

async function sendApprovedCompanions(
  types: readonly string[],
  input: { transactionId: string; actorUserId: string },
): Promise<{ sent: string[]; notReady: string[]; missing: string[] }> {
  await tryConnectMongo();
  const { Document, DocumentVersion } = await import("@/models");
  const docs = await Document.find({
    transactionId: input.transactionId,
    documentType: { $in: [...types] },
    deletedAt: null,
  })
    .select("documentType workflowStatus")
    .lean();

  const sent: string[] = [];
  const notReady: string[] = [];
  for (const d of docs) {
    if (d.workflowStatus === "sent") continue;
    const approved = await DocumentVersion.findOne({ documentId: d._id, status: "approved" })
      .sort({ version: -1 })
      .select("_id")
      .lean();
    if (!approved) {
      notReady.push(d.documentType);
      continue;
    }
    await sendDocumentToBuyer({
      documentId: String(d._id),
      versionId: String(approved._id),
      actorUserId: input.actorUserId,
    });
    sent.push(d.documentType);
  }
  const present = new Set(docs.map((d) => d.documentType));
  const missing = types.filter((t) => !present.has(t));
  return { sent, notReady, missing };
}

export async function uploadSignedDocument(input: {
  documentId: string;
  versionId: string;
  actorUserId: string;
  signatoryName: string;
  signatoryTitle?: string;
  buffer: Buffer;
  filename: string;
  mimeType: string;
  method: "controlled_upload" | "admin_recorded_external";
  signer?: "external" | "staff";
  organizationId: string;
  transactionId: string;
  ipHash?: string;
  userAgent?: string;
  /** Signed by the end buyer through a temporary link (no account). The caller has already stored the passport copy. */
  viaEndBuyerLink?: boolean;
  signingMethod?: string;
}) {
  await tryConnectMongo();
  const { SignatureRecord, Document, DocumentVersion } = await import("@/models");

  const version = await DocumentVersion.findOne({
    _id: input.versionId,
    documentId: input.documentId,
    status: { $in: ["sent", "approved", "signed"] },
  });
  if (!version) throw new Error("version_not_signable");
  const latestVersion = await DocumentVersion.findOne({ documentId: input.documentId })
    .sort({ version: -1 })
    .select("version")
    .lean();

  const passport = input.viaEndBuyerLink
    ? true
    : await Document.exists({
        transactionId: new Types.ObjectId(input.transactionId),
        documentType: "passport_copy",
        createdByUserId: new Types.ObjectId(input.actorUserId),
      });
  if (!passport) throw new Error("passport_required");

  const storageKey = `trade/signed/${input.transactionId}/${input.documentId}/${nanoid(16)}`;
  const storage = getStorageProvider();
  await storage.putPrivate({
    key: storageKey,
    body: input.buffer,
    mimeType: input.mimeType,
    filename: input.filename,
  });

  const checksum = checksumBuffer(input.buffer);

  await SignatureRecord.create({
    documentId: new Types.ObjectId(input.documentId),
    documentVersionId: version._id,
    transactionId: new Types.ObjectId(input.transactionId),
    signatoryUserId: input.viaEndBuyerLink ? undefined : new Types.ObjectId(input.actorUserId),
    signatoryOrganizationId: new Types.ObjectId(input.organizationId),
    signatoryName: input.signatoryName,
    signatoryTitle: input.signatoryTitle,
    signatureMethod: input.method,
    signedFileChecksum: checksum,
    signedStorageKey: storageKey,
    signedAt: new Date(),
    evidenceIpHash: input.ipHash,
    evidenceUserAgent: input.userAgent,
    status: "completed",
  });

  // The signed copy becomes its own immutable version so every party (and the banking adviser) can download it.
  const signedVersion = await DocumentVersion.create({
    documentId: version.documentId,
    version: (latestVersion?.version ?? version.version) + 1,
    storageKey,
    checksum,
    mimeType: input.mimeType,
    size: input.buffer.length,
    originalFilename: input.filename,
    uploadedBy: new Types.ObjectId(input.actorUserId),
    status: "signed",
    watermarkPolicy: "none",
    locked: true,
    structuredData: { signedBy: input.signatoryName, signer: input.signer ?? "external", viaEndBuyerLink: !!input.viaEndBuyerLink, signingMethod: input.signingMethod },
    selectedClauseIds: [],
  });

  const signedDoc = await Document.findByIdAndUpdate(
    input.documentId,
    {
      $set: {
        workflowStatus: "signed",
        currentVersionId: signedVersion._id,
        bankingVisible: true,
        internalOnly: false,
      },
    },
    { new: true },
  ).select("documentType").lean();

  await advanceForDocumentEvent({
    transactionId: input.transactionId,
    documentType: signedDoc?.documentType,
    event: "signed",
    signer: input.signer ?? "external",
    actorUserId: input.actorUserId,
  });

  return { checksum, storageKey, signedVersionId: String(signedVersion._id) };
}

/** Upload a new trade document file (e.g. buyer ICPO, passport copy, supplier SPA). */
export async function uploadTransactionDocument(input: {
  transactionId: string;
  organizationId: string;
  actorUserId: string;
  documentType: TradeDocumentType;
  title: string;
  buffer: Buffer;
  filename: string;
  mimeType: string;
  buyerVisible?: boolean;
  supplierVisible?: boolean;
  submitForReview?: boolean;
}) {
  await tryConnectMongo();
  // Every uploaded file is stamped with its order number in its title and file name. The file
  // contents are stored exactly as received so the evidence is never altered.
  const { Transaction: StampTx } = await import("@/models");
  const stampTx = await StampTx.findById(input.transactionId).select("transactionNumber").lean();
  const orderNo = stampTx?.transactionNumber;
  if (orderNo) {
    if (!input.title.includes(orderNo)) input.title = orderNo + " | " + input.title;
    if (!input.filename.startsWith(orderNo)) input.filename = orderNo + "_" + input.filename;
  }
  if (input.documentType === "contract_amendment") {
    // An amendment asked for before signing stops the PSA clock until the amended PSA goes out again.
    const { pausePsaReminder } = await import("@/lib/transactions/psa-reminders");
    await pausePsaReminder(input.transactionId);
  }
  const doc = await createTradeDocument({
    transactionId: input.transactionId,
    organizationId: input.organizationId,
    documentType: input.documentType,
    title: input.title,
    createdByUserId: input.actorUserId,
    buyerVisible: input.buyerVisible ?? true,
    supplierVisible: input.supplierVisible ?? false,
    internalOnly: false,
  });

  // A new passport copy replaces the signer's earlier one: only one stays active (the earlier file is kept, archived).
  if (input.documentType === "passport_copy") {
    const { Document: PassportDoc } = await import("@/models");
    await PassportDoc.updateMany(
      {
        transactionId: new Types.ObjectId(input.transactionId),
        documentType: "passport_copy",
        createdByUserId: new Types.ObjectId(input.actorUserId),
        _id: { $ne: doc._id },
        workflowStatus: { $ne: "archived" },
      },
      { $set: { workflowStatus: "archived" } },
    );
  }

  const storageKey = `trade/${input.organizationId}/${input.transactionId}/${doc._id}/v1-${nanoid(12)}`;
  const storage = getStorageProvider();
  await storage.putPrivate({
    key: storageKey,
    body: input.buffer,
    mimeType: input.mimeType,
    filename: input.filename,
  });

  const { DocumentVersion } = await import("@/models");
  const versionDoc = await DocumentVersion.create({
    documentId: doc._id,
    version: 1,
    storageKey,
    checksum: checksumBuffer(input.buffer),
    mimeType: input.mimeType,
    size: input.buffer.length,
    originalFilename: input.filename,
    uploadedBy: new Types.ObjectId(input.actorUserId),
    status: input.submitForReview ? "submitted" : "draft",
    watermarkPolicy: "none",
    locked: Boolean(input.submitForReview),
    structuredData: {},
    selectedClauseIds: [],
    submittedAt: input.submitForReview ? new Date() : undefined,
    submittedByUserId: input.submitForReview
      ? new Types.ObjectId(input.actorUserId)
      : undefined,
  });

  doc.currentVersionId = versionDoc._id;
  doc.workflowStatus = input.submitForReview ? "under_review" : "draft";
  await doc.save();

  await advanceForDocumentEvent({
    transactionId: input.transactionId,
    documentType: input.documentType,
    event: input.submitForReview ? "submitted" : "created",
    actorUserId: input.actorUserId,
  });

  await writeAuditEvent({
    action: "document.uploaded",
    targetType: "document",
    targetId: String(doc._id),
    actorUserId: input.actorUserId,
    organizationId: input.organizationId,
    metadata: { documentType: input.documentType, filename: input.filename, version: versionDoc.version, sha256: versionDoc.checksum },
  });

  return { document: doc, version: versionDoc };
}

export async function getDocumentDownloadUrl(input: {
  documentId: string;
  versionId?: string;
  userId: string;
  /** Non-staff caller: only sent/signed versions or the caller's own uploads are downloadable. */
  external?: boolean;
}): Promise<{ url: string; filename: string }> {
  await tryConnectMongo();
  const { Document, DocumentVersion } = await import("@/models");
  const doc = await Document.findById(input.documentId).lean();
  if (!doc || doc.deletedAt) throw new Error("document_not_found");

  const version = input.versionId
    ? await DocumentVersion.findById(input.versionId).lean()
    : doc.currentVersionId
      ? await DocumentVersion.findById(doc.currentVersionId).lean()
      : await DocumentVersion.findOne({ documentId: doc._id }).sort({ version: -1 }).lean();

  if (!version?.storageKey) throw new Error("version_not_found");
  if (input.external) {
    const ok =
      ["sent", "signed"].includes(String(version.status)) ||
      String(version.uploadedBy) === input.userId;
    if (!ok || String(version.documentId) !== String(doc._id)) {
      // fall back to latest released version, if any
      const released = await DocumentVersion.findOne({
        documentId: doc._id,
        status: { $in: ["sent", "signed"] },
      })
        .sort({ version: -1 })
        .lean();
      if (!released?.storageKey || input.versionId) throw new Error("version_not_found");
      return getDocumentDownloadUrl({ ...input, versionId: String(released._id) });
    }
  }

  const storage = getStorageProvider();
  const url = await storage.getSignedUrl(version.storageKey, {
    expiresInSeconds: 300,
    filename: version.originalFilename ?? `${doc.title}.pdf`,
    disposition: "attachment",
  });

  await writeAuditEvent({
    action: "file.download",
    targetType: "document",
    targetId: input.documentId,
    actorUserId: input.userId,
    metadata: { versionId: String(version._id) },
  });

  return { url, filename: version.originalFilename ?? doc.title };
}

// ---- The account holder's form: fill the red parts that are theirs, preview, submit, download a copy ----

export class HolderFormError extends Error {
  constructor(public code: "not_fillable" | "read_only" | "missing" | "not_found", message: string, public missing: string[] = []) {
    super(message);
  }
}

/**
 * The document as the account holder sees it: the whole wording as blocks, the values known now, the labels, and which red
 * parts are theirs. Black text and Finekarts' own red parts are never offered for editing.
 */
export async function loadHolderForm(documentId: string) {
  await tryConnectMongo();
  const { Transaction, Document, DocumentVersion } = await import("@/models");
  const doc = await Document.findById(documentId).lean();
  if (!doc || doc.deletedAt || !doc.transactionId) throw new HolderFormError("not_found", "Document not found.");
  const { holderFieldsOf, isHolderFillable } = await import("@/lib/documents/holder-form");
  const tx = await Transaction.findById(doc.transactionId).select("side transactionNumber").lean();
  if (!tx) throw new HolderFormError("not_found", "Document not found.");
  const side = tx.side === "supplier" ? "supplier" : "buyer";
  let template = await findPublishedTemplate(doc.documentType, side);
  if (!template) {
    await seedMissingDefaultTemplates();
    template = await findPublishedTemplate(doc.documentType, side);
  }
  if (!template) throw new HolderFormError("not_found", "This document has no wording yet.");
  const latest = await DocumentVersion.findOne({ documentId: doc._id }).sort({ version: -1 }).select("structuredData").lean();
  const saved = (latest?.structuredData ?? {}) as Record<string, unknown>;
  const edited = Boolean(saved._wordingEdited);
  const prefill = await buildDocumentPrefill(String(doc.transactionId), doc.documentType);
  const data: Record<string, unknown> = { ...prefill };
  for (const [k, v] of Object.entries(saved)) {
    if (!k.startsWith("_") && v !== undefined && v !== null && v !== "") data[k] = v;
  }
  const values = placeholderValues(data, { transactionNumber: tx.transactionNumber ?? "" });
  if (!values.buyerSignature) values.buyerSignature = "____________________";
  const blocks = template.bodyBlocks.map((b, i) => ({ type: b.type, content: b.content, order: b.order ?? i }));
  const fields = holderFieldsOf(blocks, PLACEHOLDER_LABELS);
  const fillable = isHolderFillable(doc.documentType) && !edited;
  return {
    documentId: String(doc._id),
    transactionId: String(doc.transactionId),
    transactionNumber: tx.transactionNumber ?? "",
    title: doc.title,
    documentType: doc.documentType,
    fillable,
    readOnlyReason: fillable
      ? ""
      : edited
        ? "Finekarts edited the wording of this document by hand, so it can only be read here."
        : doc.documentType === "spa"
        ? "Finekarts prepares the PSA. You read it, then sign and return it with your company stamp and your director's passport copy."
        : "This document is completed by Finekarts. You can read it and download it.",
    blocks,
    values,
    labels: PLACEHOLDER_LABELS,
    fields,
  };
}

/** The copies the account holder submitted (any user of the same organization) and the ones Finekarts released to them. */
export async function listHolderCopies(documentId: string, organizationUserIds: string[]) {
  await tryConnectMongo();
  const { DocumentVersion } = await import("@/models");
  const versions = await DocumentVersion.find({ documentId: new Types.ObjectId(documentId) }).sort({ version: -1 }).lean();
  const mine = new Set(organizationUserIds);
  return versions
    .filter((v) => mine.has(String(v.uploadedBy)) || ["sent", "signed"].includes(String(v.status)))
    .map((v) => ({
      id: String(v._id),
      version: v.version,
      status: String(v.status),
      createdAt: v.createdAt,
      submittedAt: v.submittedAt ?? null,
      byYou: mine.has(String(v.uploadedBy)),
    }));
}

/**
 * Submit: only the account holder's own keys are accepted, every one of them must be filled, then a new version of the
 * document is generated with the whole wording and handed to Finekarts for review. Nothing else in the document changes.
 */
export async function submitHolderForm(input: { documentId: string; userId: string; values: Record<string, unknown>; onBehalfOfEndBuyer?: boolean }) {
  const form = await loadHolderForm(input.documentId);
  if (!form.fillable) throw new HolderFormError(form.readOnlyReason.includes("edited") ? "read_only" : "not_fillable", form.readOnlyReason);
  const { cleanHolderValues } = await import("@/lib/documents/holder-form");
  const allowed = form.fields.map((f) => f.key);
  const typed = cleanHolderValues(input.values, allowed);
  const merged: Record<string, string> = {};
  for (const [k, v] of Object.entries(form.values)) {
    if (!["date", "transactionNumber", "buyerSignature"].includes(k) && typeof v === "string" && v.trim()) merged[k] = v;
  }
  Object.assign(merged, typed);
  const missing = form.fields.filter((f) => !merged[f.key]?.trim());
  if (missing.length) {
    throw new HolderFormError("missing", "Please complete: " + missing.map((m) => m.label).join(", ") + ".", missing.map((m) => m.key));
  }
  const { version } = await generateDocumentPdf({
    documentId: input.documentId,
    actorUserId: input.userId,
    structuredData: merged,
    isDraft: true,
    transactionNumber: form.transactionNumber,
  });
  const { DocumentVersion } = await import("@/models");
  await DocumentVersion.updateOne(
    { _id: version._id },
    { $set: { "structuredData._submittedByAccountHolder": { userId: input.userId, at: new Date().toISOString(), onBehalfOfEndBuyer: Boolean(input.onBehalfOfEndBuyer) } } },
  );
  await submitDocumentRevision({ documentId: input.documentId, versionId: String(version._id), actorUserId: input.userId });
  await writeAuditEvent({
    action: "document.holder_form_submitted",
    targetType: "document",
    targetId: input.documentId,
    transactionId: form.transactionId,
    actorUserId: input.userId,
    result: "success",
    metadata: { version: version.version, fields: Object.keys(typed), onBehalfOfEndBuyer: Boolean(input.onBehalfOfEndBuyer) },
  });
  return { version: version.version, versionId: String(version._id), form };
}
