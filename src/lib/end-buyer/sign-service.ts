import { Types } from "mongoose";
import { writeAuditEvent } from "@/lib/audit/log";
import { notifyAdmins, notifyUser } from "@/lib/notifications/service";
import { assertSignAllowed } from "@/lib/transactions/step-service";
import { uploadSignedDocument, uploadTransactionDocument } from "@/lib/transactions/trade-document-service";
import { MIME, SIGN_LIMITS, buildSignedPdf, readStoredObject, sniffFile, type EndBuyerSignMethod } from "@/lib/end-buyer/sign";

type Link = {
  _id: unknown;
  transactionId: unknown;
  documentId: unknown;
  organizationId: unknown;
  agentOrganizationId: unknown;
  createdByUserId: unknown;
};

export class SignProblem extends Error {
  constructor(message: string, public status = 422) {
    super(message);
  }
}

/** The PSA file the end buyer is asked to sign: the version Finekarts sent and nobody has signed yet. */
export async function signableVersion(documentId: unknown) {
  const { DocumentVersion, Document } = await import("@/models");
  const doc = await Document.findById(documentId).select("title documentType workflowStatus").lean();
  if (!doc || doc.documentType !== "spa") return { doc, version: null };
  const version = await DocumentVersion.findOne({ documentId, status: "sent" }).sort({ version: -1 }).lean();
  return { doc, version };
}

const fileOf = async (v: FormDataEntryValue | null, max: number, label: string) => {
  if (!(v instanceof File) || v.size === 0) return null;
  if (v.size > max) throw new SignProblem(`${label} is too large.`);
  return Buffer.from(await v.arrayBuffer());
};

/**
 * The end buyer signs the PSA through the temporary link: name, a signature (drawn, an uploaded electronic signature,
 * or a signed and stamped copy) and the passport copy. The agent never signs and cannot change anything afterwards.
 */
export async function signThroughEndBuyerLink(link: Link, form: FormData, meta: { ipHash?: string; userAgent?: string }) {
  const { Transaction, EndBuyerLink, User, OrganizationMembership } = await import("@/models");
  const { doc, version } = await signableVersion(link.documentId);
  if (!doc || !version) throw new SignProblem("There is no document waiting for your signature. Please ask your agent.", 409);
  const tx = await Transaction.findById(link.transactionId).lean();
  if (!tx) throw new SignProblem("Order not found.", 404);

  const signatoryName = String(form.get("signatoryName") ?? "").trim();
  const signatoryTitle = String(form.get("signatoryTitle") ?? "").trim() || undefined;
  const method = String(form.get("method") ?? "") as EndBuyerSignMethod;
  const missing: string[] = [];
  if (signatoryName.length < 2 || signatoryName.length > 120) missing.push("your full name");
  if (!["drawn", "image", "signed_copy"].includes(method)) missing.push("how you sign");
  if (String(form.get("confirm") ?? "") !== "true") missing.push("the confirmation that you have read and agree to this document");
  const passportBuf = await fileOf(form.get("passport"), SIGN_LIMITS.passport, "The passport copy");
  if (!passportBuf) missing.push("a copy of your passport");
  const sigBuf = await fileOf(form.get("signature"), method === "signed_copy" ? SIGN_LIMITS.signedCopy : SIGN_LIMITS.signature, "The signature file");
  if (!sigBuf) missing.push(method === "signed_copy" ? "the signed and stamped copy" : "your signature");
  if (missing.length) throw new SignProblem(`Please complete: ${missing.join(", ")}.`);

  const passportKind = sniffFile(passportBuf!);
  if (!passportKind) throw new SignProblem("The passport copy must be a PDF, PNG or JPG file.");
  const sigKind = sniffFile(sigBuf!);
  if (method === "signed_copy" ? !sigKind : sigKind !== "png" && sigKind !== "jpg") {
    throw new SignProblem(method === "signed_copy" ? "The signed copy must be a PDF, PNG or JPG file." : "The signature must be a PNG or JPG image.");
  }

  await assertSignAllowed({ tx, signer: "external", allowResign: true });

  // Single use: claim the link first so two submissions cannot both sign.
  const claimed = await EndBuyerLink.updateOne({ _id: link._id, submittedAt: { $exists: false } }, { $set: { submittedAt: new Date() } });
  if (claimed.modifiedCount === 0) throw new SignProblem("This document has already been signed.", 410);

  try {
    const orgId = String(link.organizationId);
    const txId = String(link.transactionId);
    const actor = String(link.createdByUserId);
    await uploadTransactionDocument({
      transactionId: txId,
      organizationId: orgId,
      actorUserId: actor,
      documentType: "passport_copy",
      title: `Passport copy of the end buyer (${signatoryName})`,
      buffer: passportBuf!,
      filename: `passport.${passportKind}`,
      mimeType: MIME[passportKind],
      buyerVisible: true,
      supplierVisible: false,
    });

    const signedAt = new Date();
    let signedBuf: Buffer;
    let signedMime: string;
    let filename: string;
    if (method === "signed_copy") {
      signedBuf = sigBuf!;
      signedMime = MIME[sigKind!];
      filename = `signed-${String(doc._id)}.${sigKind}`;
    } else {
      const original = version.storageKey ? await readStoredObject(version.storageKey).catch(() => null) : null;
      signedBuf = await buildSignedPdf({
        original,
        originalChecksum: String(version.checksum ?? ""),
        documentTitle: doc.title ?? "PSA",
        orderNumber: tx.transactionNumber,
        signatoryName,
        signatoryTitle,
        signature: sigBuf!,
        signatureKind: sigKind as "png" | "jpg",
        signedAt,
      });
      signedMime = "application/pdf";
      filename = `signed-${String(doc._id)}.pdf`;
    }

    const result = await uploadSignedDocument({
      documentId: String(link.documentId),
      versionId: String(version._id),
      actorUserId: actor,
      signatoryName,
      signatoryTitle,
      buffer: signedBuf,
      filename,
      mimeType: signedMime,
      method: "controlled_upload",
      signer: "external",
      organizationId: orgId,
      transactionId: txId,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
      viaEndBuyerLink: true,
      signingMethod: method,
    });

    await writeAuditEvent({
      action: "document.signed_by_end_buyer_link",
      targetType: "document",
      targetId: String(link.documentId),
      result: "success",
      metadata: { transactionId: txId, linkId: String(link._id), method, checksum: result.checksum },
    });
    const order = tx.transactionNumber ?? "an order";
    await notifyAdmins({
      type: "document_signed",
      title: `Order ${order}: the end buyer signed ${doc.title ?? "the PSA"}`,
      body: "Signed through the agent's temporary link. The passport copy is attached.",
      href: `/admin/transactions/${txId}`,
    });
    const members = await OrganizationMembership.find({ organizationId: link.agentOrganizationId, status: "active", deletedAt: null }).select("userId").lean();
    const users = await User.find({ _id: { $in: members.map((m) => m.userId) }, deletedAt: null, status: "active" }).lean();
    for (const u of users) {
      await notifyUser({
        userId: u._id,
        type: "end_buyer_signed",
        title: `Order ${order}: the end buyer signed ${doc.title ?? "the PSA"}`,
        body: "It has been sent to Finekarts. You can view it but not change it.",
        href: `/portal/agent/orders/${txId}`,
        email: { to: u.email, subject: `The end buyer signed the document for order ${order}`, text: `The end buyer signed ${doc.title ?? "the document"} for order ${order} and attached their passport copy. It has been sent to Finekarts. You can view it in your portal but you cannot change it.\n\nFinekarts Trade Desk` },
      });
    }
    return { ok: true as const };
  } catch (error) {
    // Nothing was signed: give the link back so the end buyer can try again.
    const { SignatureRecord } = await import("@/models");
    const done = await SignatureRecord.exists({ documentId: new Types.ObjectId(String(link.documentId)), documentVersionId: version._id });
    if (!done) await EndBuyerLink.updateOne({ _id: link._id }, { $unset: { submittedAt: "" } });
    throw error;
  }
}

/**
 * A buyer (or supplier) account signs the PSA on screen: it draws or uploads the signature, uploads the company stamp (which is
 * placed next to the signature) and attaches the director's passport. A signed and stamped copy can still be uploaded instead.
 */
export async function signOnScreen(input: {
  transactionId: string;
  documentId: string;
  organizationId: string;
  userId: string;
  side: "buyer" | "supplier";
  form: FormData;
  ipHash?: string;
  userAgent?: string;
}) {
  const { Transaction, Document, DocumentVersion } = await import("@/models");
  const tx = await Transaction.findById(input.transactionId).lean();
  const doc = await Document.findById(input.documentId).select("title documentType transactionId").lean();
  if (!tx || !doc || String(doc.transactionId) !== String(tx._id)) throw new SignProblem("Not found.", 404);
  if (doc.documentType !== "spa") throw new SignProblem("Only the PSA is signed here.", 409);
  const version = await DocumentVersion.findOne({ documentId: doc._id, status: "sent" }).sort({ version: -1 }).lean();
  if (!version) throw new SignProblem("There is no PSA waiting for your signature yet.", 409);

  const form = input.form;
  const signatoryName = String(form.get("signatoryName") ?? "").trim();
  const signatoryTitle = String(form.get("signatoryTitle") ?? "").trim() || undefined;
  const method = String(form.get("method") ?? "") as EndBuyerSignMethod;
  const missing: string[] = [];
  if (signatoryName.length < 2 || signatoryName.length > 120) missing.push("the signer's full name");
  if (!["drawn", "image", "signed_copy"].includes(method)) missing.push("how you sign");
  if (String(form.get("confirm") ?? "") !== "true") missing.push("the confirmation that you have read and agree to the PSA");
  const passportBuf = await fileOf(form.get("passport"), SIGN_LIMITS.passport, "The passport copy");
  if (!passportBuf) missing.push("the director's passport copy");
  const sigBuf = await fileOf(form.get("signature"), method === "signed_copy" ? SIGN_LIMITS.signedCopy : SIGN_LIMITS.signature, "The signature file");
  if (!sigBuf) missing.push(method === "signed_copy" ? "the signed and stamped copy" : "the signature");
  const stampBuf = await fileOf(form.get("stamp"), SIGN_LIMITS.signature, "The company stamp");
  if (method !== "signed_copy" && !stampBuf) missing.push("the company stamp");
  if (missing.length) throw new SignProblem(`Please complete: ${missing.join(", ")}.`);

  const passportKind = sniffFile(passportBuf!);
  if (!passportKind) throw new SignProblem("The passport copy must be a PDF, PNG or JPG file.");
  const sigKind = sniffFile(sigBuf!);
  if (method === "signed_copy" ? !sigKind : sigKind !== "png" && sigKind !== "jpg") {
    throw new SignProblem(method === "signed_copy" ? "The signed copy must be a PDF, PNG or JPG file." : "The signature must be a PNG or JPG image.");
  }
  const stampKind = stampBuf ? sniffFile(stampBuf) : null;
  if (stampBuf && stampKind !== "png" && stampKind !== "jpg") throw new SignProblem("The company stamp must be a PNG or JPG image.");

  await assertSignAllowed({ tx, signer: "external", allowResign: true });

  await uploadTransactionDocument({
    transactionId: input.transactionId,
    organizationId: input.organizationId,
    actorUserId: input.userId,
    documentType: "passport_copy",
    title: `Passport copy of the signer (${signatoryName})`,
    buffer: passportBuf!,
    filename: `passport.${passportKind}`,
    mimeType: MIME[passportKind],
    buyerVisible: input.side === "buyer",
    supplierVisible: input.side === "supplier",
  });

  let signedBuf: Buffer;
  let signedMime: string;
  let filename: string;
  if (method === "signed_copy") {
    signedBuf = sigBuf!;
    signedMime = MIME[sigKind!];
    filename = `signed-${String(doc._id)}.${sigKind}`;
  } else {
    const original = version.storageKey ? await readStoredObject(version.storageKey).catch(() => null) : null;
    signedBuf = await buildSignedPdf({
      original,
      originalChecksum: String(version.checksum ?? ""),
      documentTitle: doc.title ?? "PSA",
      orderNumber: tx.transactionNumber,
      signatoryName,
      signatoryTitle,
      signature: sigBuf!,
      signatureKind: sigKind as "png" | "jpg",
      stamp: stampBuf ? { image: stampBuf, kind: stampKind as "png" | "jpg" } : undefined,
      signedAt: new Date(),
    });
    signedMime = "application/pdf";
    filename = `signed-${String(doc._id)}.pdf`;
  }

  const result = await uploadSignedDocument({
    documentId: input.documentId,
    versionId: String(version._id),
    actorUserId: input.userId,
    signatoryName,
    signatoryTitle,
    buffer: signedBuf,
    filename,
    mimeType: signedMime,
    method: "controlled_upload",
    signer: "external",
    organizationId: input.organizationId,
    transactionId: input.transactionId,
    ipHash: input.ipHash,
    userAgent: input.userAgent,
    signingMethod: method,
  });

  await writeAuditEvent({
    action: "document.signed_on_screen",
    targetType: "document",
    targetId: input.documentId,
    actorUserId: input.userId,
    organizationId: input.organizationId,
    result: "success",
    metadata: { transactionId: input.transactionId, method, stamped: !!stampBuf, checksum: result.checksum },
  });
  await notifyAdmins({
    type: "document_signed",
    title: `Order ${tx.transactionNumber ?? ""}: the ${input.side} signed ${doc.title ?? "the PSA"}`,
    body: "Signed on screen with the company stamp. The director's passport copy is attached.",
    href: `/admin/transactions/${input.transactionId}`,
  });
  return { ok: true as const, checksum: result.checksum };
}
