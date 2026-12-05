"use client";

import { useState } from "react";

const TYPES: { key: string; label: string }[] = [
  { key: "ocean_bill_of_lading", label: "Ocean Bill of Lading (starts the tracking)" },
  { key: "commercial_invoice", label: "Commercial Invoice" },
  { key: "packing_list", label: "Packing List" },
  { key: "certificate_of_origin", label: "Certificate of Origin" },
  { key: "certificate_of_quality", label: "Certificate of Quality / Analysis" },
  { key: "certificate_of_weight_quantity", label: "Certificate of Weight and Quantity" },
  { key: "phytosanitary_certificate", label: "Phytosanitary Certificate" },
  { key: "customs_import_declaration", label: "Customs Import Declaration" },
];

/** Upload a shipping document for this shipment. A Bill of Lading with its number starts the tracking. */
export function ShippingDocumentUpload({ lotId, canStartTracking, onDone }: { lotId: string; canStartTracking: boolean; onDone?: () => void }) {
  const [type, setType] = useState("commercial_invoice");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isBl = type === "ocean_bill_of_lading";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const f = new FormData(e.currentTarget);
      f.set("shippingDocumentType", type);
      const res = await fetch(`/api/shipments/lots/${lotId}/documents`, { method: "POST", body: f });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not upload the document.");
      setMessage(json.trackingStarted ? "Uploaded. The Bill of Lading number is registered and tracking is now active for this shipment." : "Uploaded.");
      (e.target as HTMLFormElement).reset?.();
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload the document.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border border-[var(--line)] bg-white p-5 text-sm sm:grid-cols-2">
      <h3 className="font-semibold text-[var(--navy)] sm:col-span-2">Add a shipping document</h3>
      <label className="sm:col-span-2">
        <span className="text-[var(--stone)]">Document type</span>
        <select className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5" value={type} onChange={(ev) => setType(ev.target.value)}>
          {TYPES.filter((t) => t.key !== "ocean_bill_of_lading" || canStartTracking).map((t) => (
            <option key={t.key} value={t.key}>{t.label}</option>
          ))}
        </select>
      </label>
      <label className="sm:col-span-2">
        <span className="text-[var(--stone)]">Title</span>
        <input name="title" required className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5" placeholder="For example: Bill of Lading, vessel and voyage" />
      </label>
      {isBl && (
        <>
          <label>
            <span className="text-[var(--stone)]">Bill of Lading number</span>
            <input name="blNumber" required className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5" />
          </label>
          <label>
            <span className="text-[var(--stone)]">HS code on the Bill of Lading</span>
            <input name="hsCode" className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5" placeholder="e.g. 1511.10" />
          </label>
          <label className="sm:col-span-2">
            <span className="text-[var(--stone)]">Company name on the Bill of Lading</span>
            <input name="blCompanyName" className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5" />
          </label>
          <p className="text-xs text-[var(--stone)] sm:col-span-2">
            When the Bill of Lading is issued by the supplier or the logistics company and uploaded with its number, tracking starts for this shipment. If the HS code changes later, tracking carries on without a break.
          </p>
        </>
      )}
      <label className="sm:col-span-2">
        <span className="text-[var(--stone)]">File (PDF, JPG or PNG, up to 10 MB)</span>
        <input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png" className="mt-1 block w-full" />
      </label>
      <input type="hidden" name="organizationId" value="from-shipment" />
      <input type="hidden" name="transactionId" value="from-shipment" />
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className="rounded bg-[var(--navy)] px-4 py-2 text-white disabled:opacity-60">{busy ? "Uploading..." : "Upload"}</button>
        {message ? <span className="text-emerald-700">{message}</span> : null}
        {error ? <span className="text-red-700">{error}</span> : null}
      </div>
    </form>
  );
}
