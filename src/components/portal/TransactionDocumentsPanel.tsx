"use client";

import { FormEvent, useState } from "react";
import { PassportCamera } from "@/components/portal/PassportCamera";
import { ProcedureAcceptance } from "@/components/portal/ProcedureAcceptance";

type Doc = {
  id: string;
  title: string;
  documentType?: string;
  workflowStatus: string;
  currentVersionId?: string | null;
};

const UPLOAD_TYPES = [
  { value: "loi", label: "Letter of Intent (LOI)" },
  { value: "icpo", label: "ICPO" },
  { value: "spa", label: "SPA / PSA" },
  { value: "proposed_lc_wording", label: "LC wording" },
  { value: "proforma_invoice", label: "Proforma invoice" },
  { value: "letter_of_credit", label: "Letter of Credit (real LC from the buyer's bank)" },
  { value: "commercial_invoice", label: "Commercial invoice" },
  { value: "passport_copy", label: "Passport copy (signer)" },
  { value: "rwa", label: "RWA - Ready, Willing and Able letter (from your bank)" },
  { value: "cis", label: "CIS - Corporate Information Sheet" },
  { value: "fis", label: "FIS - Financial Information Services document" },
  { value: "contract_amendment", label: "Amendment (PSA or LC)" },
  { value: "other", label: "Passport / other signer document" },
];

export function TransactionDocumentsPanel({
  transactionId,
  documents,
  canUpload = true,
  onUploaded,
  mode = "buyer",
  isStaff = false,
}: {
  transactionId: string;
  documents: Doc[];
  canUpload?: boolean;
  onUploaded?: () => void;
  mode?: "buyer" | "supplier";
  isStaff?: boolean;
}) {
  const uploadTypes = UPLOAD_TYPES.filter((t) =>
    isStaff
      ? true
      : mode === "buyer"
        ? ["icpo", "loi", "passport_copy", "rwa", "fis", "cis", "contract_amendment", "other"].includes(t.value)
        : t.value !== "icpo" && t.value !== "rwa" && t.value !== "fis" && t.value !== "cis" && t.value !== "commercial_invoice",
  );
  const [signDocId, setSignDocId] = useState<string | null>(null);
  const [signerName, setSignerName] = useState("");
  const [passportFile, setPassportFile] = useState<File | null>(null);
  const [cameraKey, setCameraKey] = useState(0);

  async function signAndReturn(e: FormEvent<HTMLFormElement>, d: Doc) {
    e.preventDefault();
    const file = (e.currentTarget.elements.namedItem("signedFile") as HTMLInputElement).files?.[0];
    if (!file || !d.currentVersionId || !signerName.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("versionId", d.currentVersionId);
      body.append("signatoryName", signerName.trim());
      const res = await fetch(`/api/transactions/${transactionId}/documents/${d.id}/sign`, {
        method: "POST",
        credentials: "same-origin",
        body,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Signing failed");
      setMessage("Signed copy returned. Remember a passport copy of the signer must be uploaded first.");
      setSignDocId(null);
      onUploaded?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Signing failed.");
    } finally {
      setBusy(false);
    }
  }
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [docType, setDocType] = useState("icpo");
  const [title, setTitle] = useState("");

  async function download(docId: string) {
    const res = await fetch(
      `/api/transactions/${transactionId}/documents/${docId}/download`,
      { credentials: "same-origin" },
    );
    const json = await res.json();
    if (!res.ok || !json.url) {
      setMessage(json.error ?? "Download failed.");
      return;
    }
    window.open(json.url, "_blank", "noopener,noreferrer");
  }

  async function onUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canUpload) return;
    const form = e.currentTarget;
    const fileInput = form.elements.namedItem("file") as HTMLInputElement | null;
    const file = docType === "passport_copy" ? passportFile : fileInput?.files?.[0];
    if (!file) return;

    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("documentType", docType);
      body.append("title", title || UPLOAD_TYPES.find((t) => t.value === docType)?.label || "Document");
      body.append("submitForReview", "true");

      const res = await fetch(`/api/transactions/${transactionId}/documents/upload`, {
        method: "POST",
        credentials: "same-origin",
        body,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      setMessage("Document uploaded and submitted for review.");
      form.reset();
      setPassportFile(null);
      setCameraKey((k) => k + 1);
      onUploaded?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-[var(--line)] bg-white p-5">
      {mode === "buyer" && !isStaff ? (
        <ProcedureAcceptance transactionId={transactionId} hasIcpo={documents.some((d) => d.documentType === "icpo")} onAccepted={onUploaded} />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-[var(--navy)]">Documents</h2>
        {documents.length > 0 ? (
          <a
            className="btn text-xs"
            href={`/api/transactions/${transactionId}/documents/package`}
            download
          >
            Download all documents (ZIP)
          </a>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-[var(--stone)]">
        Upload PDF or accepted formats. Each document is stored separately and audited. The ZIP holds
        only this transaction&apos;s documents, ready to give to the bank.
      </p>

      {documents.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--stone)]">No documents yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
          {documents.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="font-medium text-[var(--navy)]">{d.title}</p>
                <p className="text-xs text-[var(--stone)]">
                  {d.documentType ?? "document"} · {d.workflowStatus.replaceAll("_", " ")}
                </p>
              </div>
              <div className="flex gap-2">
                {!isStaff && d.documentType === "spa" && ["sent", "approved"].includes(d.workflowStatus) ? (
                  <button type="button" className="btn text-xs" onClick={() => setSignDocId(d.id)}>
                    Sign and return
                  </button>
                ) : null}
                {!isStaff && d.documentType && ["sco", "fco", "icpo", "spa", "proposed_lc_wording", "proforma_invoice"].includes(d.documentType) ? (
                  <a className="btn text-xs" href={`/portal/${mode === "supplier" ? "supplier" : "buyer"}/forms/${transactionId}/${d.id}`}>
                    {mode === "supplier" ? "Read and fill" : ["loi", "icpo"].includes(d.documentType) ? "Fill, preview and submit" : "Read"}
                  </a>
                ) : null}
                <button type="button" className="btn text-xs" onClick={() => download(d.id)}>
                  Download
                </button>
              </div>
              {signDocId === d.id ? (
                <form onSubmit={(e) => signAndReturn(e, d)} className="w-full space-y-2 pt-2">
                  <p className="text-xs text-[var(--stone)]">
                    Upload the signed and stamped PDF. A passport copy of the signer must already be
                    uploaded (type: Passport copy).
                  </p>
                  <input
                    className="field"
                    placeholder="Signatory full name"
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    required
                  />
                  <input className="field text-sm" name="signedFile" type="file" accept=".pdf,.png,.jpg,.jpeg" required />
                  <button className="btn btn-primary" type="submit" disabled={busy}>
                    Submit signed copy
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canUpload ? (
        <form onSubmit={onUpload} className="mt-5 space-y-3 border-t border-[var(--line)] pt-4">
          <p className="text-sm font-medium text-[var(--navy)]">Upload document</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="label text-xs">
              Type
              <select
                className="field mt-1"
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
              >
                {uploadTypes.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="label text-xs">
              Title (optional)
              <input
                className="field mt-1"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. ICPO — Sunflower oil"
              />
            </label>
          </div>
          {docType === "passport_copy" ? (
            <PassportCamera key={cameraKey} busy={busy} onFile={setPassportFile} />
          ) : (
            <input className="field text-sm" name="file" type="file" accept=".pdf,.png,.jpg,.jpeg" required />
          )}
          <button className="btn btn-primary" type="submit" disabled={busy || (docType === "passport_copy" && !passportFile)}>
            {busy ? "Uploading…" : "Upload & submit"}
          </button>
        </form>
      ) : null}

      {message ? <p className="mt-3 text-sm text-[var(--stone)]">{message}</p> : null}
    </section>
  );
}
