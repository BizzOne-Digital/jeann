import { buildAccountForm, type AccountForm } from "@/lib/documents/account-form";
import { cleanDocumentDetails, documentDetailsSchemaFor, type OrgKind } from "@/lib/organizations/document-details";

export type FormResult = { status: number; json: Record<string, unknown> };

/**
 * One implementation of "read the document, fill your red parts, preview, submit" for any account holder.
 * The caller has already decided who may do this and for which account (organizationId). Only the keys that belong to
 * that kind of account are accepted, so a black part of the document can never be changed here.
 */
export async function runAccountForm(input: {
  documentId: string;
  organizationId: string;
  kind: OrgKind;
  title: string;
  method: "GET" | "POST";
  body?: { action?: string; values?: Record<string, unknown> };
  /** Called once, after a complete form has been saved. */
  onSubmitted?: (form: AccountForm) => Promise<void>;
}): Promise<FormResult> {
  const { Organization } = await import("@/models");
  const org = await Organization.findById(input.organizationId).select("documentDetails").lean();
  const saved = cleanDocumentDetails(input.kind, org?.documentDetails as Record<string, unknown> | undefined);

  if (input.method === "GET") {
    const form = await buildAccountForm({ documentId: input.documentId, kind: input.kind, details: saved });
    return { status: 200, json: { title: input.title, ...form } };
  }

  const body = input.body ?? {};
  const parsed = documentDetailsSchemaFor(input.kind).safeParse(body.values ?? {});
  if (!parsed.success) return { status: 422, json: { error: "One of the entries is not valid or is too long." } };
  const merged = { ...saved, ...cleanDocumentDetails(input.kind, parsed.data as Record<string, unknown>) };

  const form = await buildAccountForm({ documentId: input.documentId, kind: input.kind, details: merged });
  if (!form.fillable) {
    return { status: 409, json: { error: "This document was edited by Finekarts and is read-only here.", ...form } };
  }
  if (body.action !== "submit") return { status: 200, json: { ok: true, ...form } };

  if (form.missing.length) {
    return {
      status: 422,
      json: { error: "Please complete: " + form.missing.map((f) => f.label).join(", ") + ".", ...form },
    };
  }
  await Organization.updateOne({ _id: input.organizationId }, { $set: { documentDetails: merged } });
  if (input.onSubmitted) await input.onSubmitted(form);
  return { status: 200, json: { ok: true, submitted: true, ...form } };
}
