"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BUYER_ICPO_REVIEW_NOTICE,
  BUYER_LOI_REVIEW_NOTICE,
} from "@/lib/content/buyer-portal-guidance";
import { BuyerIcpoGuidancePanel } from "@/components/portal/BuyerIcpoGuidancePanel";
import { ICPO_SPECIFICATION_NOTE } from "@/lib/content/buyer-portal-guidance";
import { BuyerPortalAssistant } from "@/components/portal/BuyerPortalAssistant";
import { BuyerRequiredDocsPanel } from "@/components/portal/BuyerRequiredDocsPanel";
import { BuyerProcessPanel } from "@/components/portal/BuyerProcessPanel";
import { ProductPicker, type PickerProduct } from "@/components/portal/ProductPicker";

type PaymentTerm = { id: string; structure: string; iccCode: string; preferred?: boolean };

type Mode =
  | "loi_form"
  | "icpo_form"
  | "icpo_upload"
  | "loi_upload"
  | "required_docs"
  | "psa"
  | "invoice"
  | "banking";

/** A request that Finekarts sent back for more information, reopened so the buyer can change it and submit it again. */
export type BuyerRequestInitial = {
  id: string;
  reference: string;
  staffMessage?: string;
  productName?: string;
  productId?: string;
  specificationVersionId?: string;
  quantity?: string;
  destinationPort?: string;
  destinationCountry?: string;
  incoterm?: "FOB" | "CIF";
  pricePerMt?: string;
  requestedSpecification?: string;
  packaging?: string;
  paymentTermId?: string;
  notes?: string;
  submissionKind?: string;
};

/** The wording of the warnings, edited in the admin (Warnings & Notices). Without it the built-in text is shown. */
export type BuyerPortalNotices = {
  icpo_legal_warning?: string;
  icpo_specification_note?: string;
  icpo_review_notice?: string;
  loi_review_notice?: string;
  psa_definition?: string;
};

export function BuyerPurchaseOrderWorkspace({ initial, notices }: { initial?: BuyerRequestInitial; notices?: BuyerPortalNotices } = {}) {
  const reviewNoticeIcpo = notices?.icpo_review_notice ?? BUYER_ICPO_REVIEW_NOTICE;
  const reviewNoticeLoi = notices?.loi_review_notice ?? BUYER_LOI_REVIEW_NOTICE;
  const specificationNote = notices?.icpo_specification_note ?? ICPO_SPECIFICATION_NOTE;
  // The LOI comes first: it is the document most buyers, agents and brokers start with. A reopened ICPO stays an ICPO.
  const [mode, setMode] = useState<Mode>(initial?.submissionKind === "icpo_form" ? "icpo_form" : "loi_form");
  const isLoiForm = mode === "loi_form";
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerm[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [productName, setProductName] = useState(initial?.productName ?? "");
  // Chosen from the product list: the order reference is created as soon as a product is chosen.
  const [productId, setProductId] = useState(initial?.productId ?? "");
  const [specificationVersionId, setSpecificationVersionId] = useState(initial?.specificationVersionId ?? "");
  const [draftId, setDraftId] = useState(initial?.id ?? "");
  const [orderReference, setOrderReference] = useState(initial?.reference ?? "");
  const [pickedProduct, setPickedProduct] = useState<PickerProduct | null>(null);
  const [quantity, setQuantity] = useState(initial?.quantity ?? "");
  const [destinationPort, setDestinationPort] = useState(initial?.destinationPort ?? "");
  const [destinationCountry, setDestinationCountry] = useState(initial?.destinationCountry ?? "");
  const [incoterm, setIncoterm] = useState<"FOB" | "CIF">(initial?.incoterm ?? "CIF");
  const [pricePerMt, setPricePerMt] = useState(initial?.pricePerMt ?? "");
  const [requestedSpecification, setRequestedSpecification] = useState(initial?.requestedSpecification ?? "");
  const [packaging, setPackaging] = useState(initial?.packaging ?? "");
  const [paymentTermId, setPaymentTermId] = useState(initial?.paymentTermId ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [icpoLegalAck, setIcpoLegalAck] = useState(false);
  const [discussFirst, setDiscussFirst] = useState(true);
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  useEffect(() => {
    fetch("/api/payment-terms")
      .then((r) => r.json())
      .then((data: { items?: PaymentTerm[] }) => {
        const items = data.items ?? [];
        setPaymentTerms(items);
        const preferred = items.find((t) => t.preferred);
        if (preferred && !initial?.paymentTermId) setPaymentTermId(preferred.id);
      })
      .catch(() => setPaymentTerms([]));
    // Runs once on opening: the payment term of a reopened request must not be replaced by the preferred one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createDraft(payload: Record<string, unknown>) {
    const res = await fetch("/api/portal/buyer/requests", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { id?: string; error?: string };
    if (!res.ok || !data.id) throw new Error(data.error || "Unable to create request.");
    return data.id;
  }

  /** Choosing a product fills the specification and creates the order reference. */
  async function onPickProduct(product: PickerProduct) {
    setError(null);
    setProductName(product.name);
    setProductId(product.id);
    setSpecificationVersionId(product.specificationVersionId ?? "");
    setPickedProduct(product);
    if (product.specification) setRequestedSpecification(product.specification);
    if (product.packaging.length && !packaging) setPackaging(product.packaging.join(", "));
    const payload = {
      submissionKind: isLoiForm ? "loi_form" : "icpo_form",
      productName: product.name,
      productId: product.id,
      productCategoryId: product.categoryId,
      specificationVersionId: product.specificationVersionId,
      requestedSpecification: product.specification || undefined,
      unit: "MT",
      incoterm,
      originPreference: product.origins.length ? product.origins.join(" / ") : undefined,
      inspection: product.inspections?.length ? product.inspections.join(", ") : undefined,
    };
    try {
      if (draftId) {
        const res = await fetch("/api/portal/buyer/requests/" + draftId, {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const updated = (await res.json().catch(() => ({}))) as { reference?: string };
        if (!res.ok) throw new Error("Unable to update your order.");
        if (updated.reference) setOrderReference(updated.reference);
      } else {
        const res = await fetch("/api/portal/buyer/requests", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { id?: string; reference?: string; error?: string };
        if (!res.ok || !data.id) throw new Error(data.error || "Unable to create your order reference.");
        setDraftId(data.id);
        setOrderReference(data.reference ?? "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create your order reference.");
    }
  }

  async function submitRequest(id: string) {
    const res = await fetch(`/api/portal/buyer/requests/${id}/submit`, {
      method: "POST",
      credentials: "same-origin",
    });
    const data = (await res.json()) as {
      ok?: boolean;
      reference?: string;
      reviewNotice?: string;
      error?: string;
    };
    if (!res.ok) throw new Error(data.error || "Unable to submit.");
    return data;
  }

  async function uploadAttachment(id: string, file: File) {
    const body = new FormData();
    body.append("file", file);
    const res = await fetch(`/api/portal/buyer/requests/${id}/attachment`, {
      method: "POST",
      credentials: "same-origin",
      body,
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(data.error || "Upload failed.");
  }

  async function onSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!isLoiForm && !icpoLegalAck) {
      setError("Please acknowledge the ICPO legal notice.");
      return;
    }
    setBusy(true);
    try {
      const formPayload = {
        submissionKind: isLoiForm ? "loi_form" : "icpo_form",
        productName,
        productId: productId || undefined,
        specificationVersionId: specificationVersionId || undefined,
        quantity,
        unit: "MT",
        destinationPort,
        destinationCountry,
        incoterm,
        pricePerMt: pricePerMt ? Number(pricePerMt) : undefined,
        requestedSpecification,
        packaging,
        paymentTermId,
        notes,
        message:
          !isLoiForm && discussFirst
            ? "Buyer asked to discuss order with trade desk before final ICPO."
            : undefined,
      };
      let id = draftId;
      if (id) {
        const res = await fetch("/api/portal/buyer/requests/" + id, {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formPayload),
        });
        if (!res.ok) throw new Error("Unable to save your order.");
      } else {
        id = await createDraft(formPayload);
      }
      const result = await submitRequest(id);
      setMessage(
        `${isLoiForm ? reviewNoticeLoi : reviewNoticeIcpo} Reference: ${result.reference ?? "—"}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitUpload(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!uploadFile) {
      setError("Attach your PO, ICPO, or LOI PDF.");
      return;
    }
    if (mode === "icpo_upload" && !icpoLegalAck) {
      setError("Please acknowledge the ICPO legal notice.");
      return;
    }
    setBusy(true);
    try {
      const id = await createDraft({
        submissionKind: mode,
        productName: productName || (mode === "loi_upload" ? "LOI — product TBD" : "ICPO upload"),
        notes,
      });
      await uploadAttachment(id, uploadFile);
      const result = await submitRequest(id);
      const notice = mode === "loi_upload" ? reviewNoticeLoi : reviewNoticeIcpo;
      setMessage(`${notice} Reference: ${result.reference ?? "—"}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setBusy(false);
    }
  }

  const isProcessTab =
    mode === "required_docs" || mode === "psa" || mode === "invoice" || mode === "banking";

  return (
    <div
      className={
        isProcessTab ? "max-w-3xl" : "grid gap-8 lg:grid-cols-[1fr_minmax(280px,340px)]"
      }
    >
      <div className="space-y-6">
        {initial?.staffMessage ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-medium">Finekarts asks you for more information on {initial.reference}</p>
            <p className="mt-1 whitespace-pre-line">{initial.staffMessage}</p>
            <p className="mt-2 text-xs">Change what is needed below and submit it again. Finekarts receives it and replies.</p>
          </div>
        ) : null}
        <p className="text-sm text-[var(--stone)]">
          The LOI is optional. Once you have reviewed the SCO, you can go straight to the ICPO.
        </p>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["loi_form", "Fill LOI form"],
              ["loi_upload", "Upload LOI"],
              ["icpo_form", "Fill ICPO form"],
              ["icpo_upload", "Upload ICPO / PO"],
              ["required_docs", "CIS, RWA, FIS"],
              ["psa", "PSA"],
              ["invoice", "Proforma Invoice"],
              ["banking", "Banking (LC)"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                mode === key
                  ? "bg-[var(--navy)] text-white"
                  : "border border-[var(--line)] bg-white text-[var(--stone)]"
              }`}
              onClick={() => setMode(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === "required_docs" ? (
          <BuyerRequiredDocsPanel onNext={() => setMode("psa")} />
        ) : mode === "psa" ? (
          <BuyerProcessPanel step="psa" onNext={() => setMode("invoice")} />
        ) : mode === "invoice" ? (
          <BuyerProcessPanel step="invoice" onNext={() => setMode("banking")} />
        ) : mode === "banking" ? (
          <BuyerProcessPanel step="banking" />
        ) : mode === "icpo_form" || mode === "loi_form" ? (
          <form
            onSubmit={onSubmitForm}
            className="space-y-4 rounded-lg border border-[var(--line)] bg-white p-5 sm:p-8"
          >
            {isLoiForm ? (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {reviewNoticeLoi}
              </p>
            ) : null}
            <p className="text-sm text-[var(--stone)]">
              {isLoiForm
                ? "A Letter of Intent states what you intend to buy. Price, specification and packaging are optional here and can be agreed later. "
                : "Complete all fields below. "}
              Quantities are in <strong>metric tons (MT)</strong>. Incoterms: <strong>FOB</strong> or <strong>CIF</strong> only.
            </p>
            <div className="label block">
              <label htmlFor="product-picker">Product name</label>
              <ProductPicker
                value={productName}
                onTextChange={setProductName}
                pickedId={productId}
                onClearPick={() => {
                  setProductId("");
                  setSpecificationVersionId("");
                  setPickedProduct(null);
                }}
                onPick={onPickProduct}
              />
              {orderReference ? (
                <p className="mt-2 text-sm font-normal normal-case tracking-normal text-[var(--navy)]">
                  Your Master Transaction ID: <strong>{orderReference}</strong>
                  {pickedProduct?.specificationName ? " (specification: " + pickedProduct.specificationName + ")" : ""}
                </p>
              ) : (
                <p className="mt-1 text-xs font-normal normal-case tracking-normal text-[var(--stone)]">
                  Choose a product from the list. Its specification fills in and your Master Transaction ID is created.
                </p>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="label">
                Quantity (MT)
                <input
                  className="field mt-1 w-full"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                />
              </label>
              <label className="label">
                Price per MT
                <input
                  className="field mt-1 w-full"
                  type="number"
                  min="0"
                  step="0.01"
                  value={pricePerMt}
                  onChange={(e) => setPricePerMt(e.target.value)}
                  required={!isLoiForm}
                />
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="label">
                Destination port
                <input
                  className="field mt-1 w-full"
                  value={destinationPort}
                  onChange={(e) => setDestinationPort(e.target.value)}
                  required
                />
              </label>
              <label className="label">
                Destination country
                <input
                  className="field mt-1 w-full"
                  value={destinationCountry}
                  onChange={(e) => setDestinationCountry(e.target.value)}
                />
              </label>
            </div>
            <label className="label block">
              Incoterms
              <select
                className="field mt-1 w-full"
                value={incoterm}
                onChange={(e) => {
                  const next = e.target.value as "FOB" | "CIF";
                  setIncoterm(next);
                  // The Incoterm is part of the order number, so keep the number in step.
                  if (draftId) {
                    fetch("/api/portal/buyer/requests/" + draftId, {
                      method: "PUT",
                      credentials: "same-origin",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ incoterm: next }),
                    })
                      .then((r) => (r.ok ? r.json() : null))
                      .then((d: { reference?: string } | null) => {
                        if (d?.reference) setOrderReference(d.reference);
                      })
                      .catch(() => undefined);
                  }
                }}
              >
                <option value="FOB">FOB</option>
                <option value="CIF">CIF</option>
              </select>
            </label>
            <label className="label block">
              Product specification
              <textarea
                className="field mt-1 min-h-24 w-full"
                value={requestedSpecification}
                onChange={(e) => setRequestedSpecification(e.target.value)}
                required={!isLoiForm}
              />
              <span className="mt-1 block text-xs font-normal normal-case tracking-normal text-amber-800">
                {specificationNote}
              </span>
            </label>
            <label className="label block">
              Packaging type
              <input
                className="field mt-1 w-full"
                value={packaging}
                onChange={(e) => setPackaging(e.target.value)}
                placeholder="e.g. Flexitank, FIBC, bulk vessel"
                required={!isLoiForm}
              />
            </label>
            {paymentTerms.length > 0 ? (
              <label className="label block">
                Payment term (must match enabled contract payment option)
                <select
                  className="field mt-1 w-full"
                  value={paymentTermId}
                  onChange={(e) => setPaymentTermId(e.target.value)}
                >
                  {paymentTerms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.structure} ({t.iccCode})
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="label block">
              Notes for trade desk
              <textarea
                className="field mt-1 min-h-20 w-full"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            {isLoiForm ? null : (
              <>
                <label className="flex gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={discussFirst}
                    onChange={(e) => setDiscussFirst(e.target.checked)}
                  />
                  I prefer to discuss this order with the trade desk before treating my ICPO as final.
                </label>
                <label className="flex gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={icpoLegalAck}
                    onChange={(e) => setIcpoLegalAck(e.target.checked)}
                    required
                  />
                  I understand the ICPO legal notice (see guidance panel).
                </label>
              </>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Submitting…" : isLoiForm ? "Submit LOI for review" : "Submit ICPO for review"}
            </button>
          </form>
        ) : (
          <form
            onSubmit={onSubmitUpload}
            className="space-y-4 rounded-lg border border-[var(--line)] bg-white p-5 sm:p-8"
          >
            {mode === "loi_upload" ? (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {reviewNoticeLoi}
              </p>
            ) : (
              <p className="text-sm text-[var(--stone)]">
                Upload a signed PO or ICPO (PDF). Ensure it includes product, MT quantity, port,
                FOB/CIF, price per MT, specification, and packaging.
              </p>
            )}
            <label className="label block">
              Product name (if known)
              <input
                className="field mt-1 w-full"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
              />
            </label>
            <label className="label block">
              PDF document
              <input
                className="mt-1 block w-full text-sm"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                required
              />
            </label>
            {mode === "icpo_upload" ? (
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={icpoLegalAck}
                  onChange={(e) => setIcpoLegalAck(e.target.checked)}
                />
                I understand the ICPO legal notice.
              </label>
            ) : null}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Uploading…" : mode === "loi_upload" ? "Submit LOI" : "Submit ICPO upload"}
            </button>
          </form>
        )}

        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {message ? (
          <p className="text-sm text-[var(--forest)]">
            {message}{" "}
            <Link href="/portal/buyer/requests" className="font-semibold underline">
              View requests
            </Link>
          </p>
        ) : null}
      </div>

      {isProcessTab ? null : (
        <div className="space-y-4">
          <BuyerIcpoGuidancePanel legalWarning={notices?.icpo_legal_warning} psaDefinition={notices?.psa_definition} />
          <BuyerPortalAssistant />
        </div>
      )}
    </div>
  );
}
