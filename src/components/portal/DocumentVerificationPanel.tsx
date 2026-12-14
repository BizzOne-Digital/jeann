"use client";

import { useCallback, useEffect, useState } from "react";

type Rec = {
  id: string; title: string; documentType: string | null; status: string; version: number | null; sha256: string | null; issuer: string | null;
  issueDate: string | null; expiryDate: string | null; uploadedBy: string | null; uploadedAt: string | null; verifiedBy: string | null; verifiedAt: string | null;
  verificationSource: string | null; reason: string | null;
};

const COLOR: Record<string, string> = { RECEIVED: "text-[var(--stone)]", UNDER_REVIEW: "text-amber-700", SOURCE_VERIFIED: "text-green-700", REJECTED: "text-red-700", EXPIRED: "text-red-700", SUPERSEDED: "text-[var(--stone)]" };
const d = (v: string | null) => (v ? new Date(v).toLocaleDateString() : "-");

/** Document records of an order. A document that has only been received is not verified: a reviewer moves it on and names the source. */
export function DocumentVerificationPanel({ transactionId, canReview = true }: { transactionId: string; canReview?: boolean }) {
  const [rows, setRows] = useState<Rec[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [f, setF] = useState({ status: "UNDER_REVIEW", source: "", reason: "", issuer: "", issueDate: "", expiryDate: "" });
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/transactions/${transactionId}/document-records`, { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return setError(j.error ?? "The document records could not be opened.");
    setRows(j.documents);
  }, [transactionId]);
  useEffect(() => { void load(); }, [load]);

  async function apply(id: string) {
    setBusy(true); setError(""); setNote("");
    const body = { status: f.status, source: f.source, reason: f.reason, issuer: f.issuer || undefined, issueDate: f.issueDate || undefined, expiryDate: f.expiryDate || undefined };
    const res = await fetch(`/api/transactions/${transactionId}/documents/${id}/verification`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(j.error ?? "The change could not be saved.");
    setNote("Saved and recorded in the audit trail."); setOpen(null); void load();
  }

  const input = "rounded border border-[var(--line)] p-2 text-sm";
  return (
    <section className="rounded-lg border border-[var(--line)] bg-white p-4 text-sm">
      <h3 className="font-semibold text-[var(--navy)]">Document records and verification</h3>
      <p className="mt-1 text-[var(--stone)]">A document that has only been received is not verified. Move it to under review, then to source verified (name the source) or rejected (give the reason).</p>
      {error ? <p className="mt-2 text-red-700">{error}</p> : null}
      {note ? <p className="mt-2 text-green-700">{note}</p> : null}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left">
          <thead><tr><th className="p-2">Document</th><th className="p-2">Status</th><th className="p-2">Version</th><th className="p-2">SHA-256</th><th className="p-2">Uploaded</th><th className="p-2">Verified</th><th className="p-2"></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <FragmentRow key={r.id}>
                <tr className="border-t border-[var(--line)] align-top">
                  <td className="p-2">{r.title}<span className="block text-xs text-[var(--stone)]">{r.documentType}</span></td>
                  <td className={`p-2 font-medium ${COLOR[r.status] ?? ""}`}>{r.status.replace(/_/g, " ")}</td>
                  <td className="p-2">{r.version ?? "-"}</td>
                  <td className="p-2 break-all text-xs">{r.sha256 ? r.sha256.slice(0, 16) + "..." : "-"}</td>
                  <td className="p-2 text-xs">{r.uploadedBy ?? "-"}<br />{d(r.uploadedAt)}</td>
                  <td className="p-2 text-xs">{r.verifiedBy ? <>{r.verifiedBy}<br />{d(r.verifiedAt)}{r.verificationSource ? <><br />Source: {r.verificationSource}</> : null}{r.status === "REJECTED" && r.reason ? <><br />Reason: {r.reason}</> : null}</> : "-"}{r.expiryDate ? <><br />Expires {d(r.expiryDate)}</> : null}</td>
                  <td className="p-2">{canReview && r.status !== "SUPERSEDED" ? <button type="button" className="underline" onClick={() => setOpen(open === r.id ? null : r.id)}>Review</button> : null}</td>
                </tr>
                {open === r.id ? (
                  <tr className="bg-[var(--line)]/10"><td colSpan={7} className="p-3">
                    <div className="flex flex-wrap gap-2">
                      <select className={input} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                        <option value="UNDER_REVIEW">Under review</option><option value="SOURCE_VERIFIED">Source verified</option><option value="REJECTED">Rejected</option>
                      </select>
                      {f.status === "SOURCE_VERIFIED" ? <input className={input + " min-w-[16rem]"} placeholder="Source that confirmed it (required)" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} /> : null}
                      {f.status === "REJECTED" ? <input className={input + " min-w-[16rem]"} placeholder="Reason (at least 8 characters)" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /> : null}
                      <input className={input} placeholder="Issuer (optional)" value={f.issuer} onChange={(e) => setF({ ...f, issuer: e.target.value })} />
                      <label className="flex items-center gap-1">Issued<input type="date" className={input} value={f.issueDate} onChange={(e) => setF({ ...f, issueDate: e.target.value })} /></label>
                      <label className="flex items-center gap-1">Expires<input type="date" className={input} value={f.expiryDate} onChange={(e) => setF({ ...f, expiryDate: e.target.value })} /></label>
                      <button type="button" disabled={busy} className="rounded bg-[var(--navy)] px-3 py-2 text-white" onClick={() => apply(r.id)}>Save</button>
                    </div>
                  </td></tr>
                ) : null}
              </FragmentRow>
            ))}
            {rows.length === 0 ? <tr><td className="p-3 text-[var(--stone)]" colSpan={7}>No documents yet.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
