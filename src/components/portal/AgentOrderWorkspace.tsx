"use client";

import { useCallback, useEffect, useState } from "react";

type View = {
  transaction: { id: string; transactionNumber: string; workflowLabel: string };
  steps: { key: string; order: number; title: string; status: string }[];
  documents: { id: string; title: string; documentType: string; workflowStatus: string; currentVersionId: string | null; createdAt: string }[];
};

const FILLABLE = ["sco", "fco", "icpo", "spa", "proposed_lc_wording", "proforma_invoice"];

const TYPES: [string, string][] = [
  ["icpo", "ICPO"],
  ["cis", "Company information sheet"],
  ["rwa", "Representation and warranty agreement"],
  ["fis", "Financial information sheet"],
  ["passport_copy", "Passport copy"],
  ["letter_of_credit", "Letter of credit"],
  ["contract_amendment", "Contract amendment"],
  ["other", "Other"],
];

export function AgentOrderWorkspace({ orderId }: { orderId: string }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [linkInfo, setLinkInfo] = useState<Record<string, { url?: string; expiresAt?: string; links?: { id: string; status: string; purpose?: string; expiresAt: string; openCount: number }[] }>>({});

  const load = useCallback(async () => {
    const res = await fetch(`/api/portal/agent/orders/${orderId}`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "This order could not be opened.");
    setView(data);
  }, [orderId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { for (const d of view?.documents ?? []) if (FILLABLE.includes(d.documentType)) void loadLinks(d.id); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.documents.length]);

  async function download(docId: string) {
    const res = await fetch(`/api/portal/agent/orders/${orderId}/documents/${docId}/download`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "Download failed.");
    window.location.href = data.url;
  }

  async function loadLinks(docId: string) {
    const res = await fetch(`/api/portal/agent/orders/${orderId}/documents/${docId}/links`, { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setLinkInfo((p) => ({ ...p, [docId]: { ...p[docId], links: j.links } }));
  }

  async function makeLink(docId: string, purpose: "fill" | "sign" = "fill") {
    setError("");
    const res = await fetch(`/api/portal/agent/orders/${orderId}/documents/${docId}/links`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purpose }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return setError(j.error ?? "Could not create the link.");
    setLinkInfo((p) => ({ ...p, [docId]: { ...p[docId], url: j.url, expiresAt: j.expiresAt } }));
    void loadLinks(docId);
  }

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(""); setMessage("");
    const form = e.currentTarget;
    const res = await fetch(`/api/portal/agent/orders/${orderId}/documents`, { method: "POST", body: new FormData(form) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Upload failed.");
    form.reset();
    setMessage("The document was sent to Finekarts.");
    void load();
  }

  if (error && !view) return <p className="text-sm text-red-700">{error}</p>;
  if (!view) return <p className="text-sm text-[var(--stone)]">Loading...</p>;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-[var(--line)] bg-white p-5">
        <p className="text-sm text-[var(--stone)]">Master Transaction ID</p>
        <p className="text-xl font-semibold">{view.transaction.transactionNumber}</p>
        <p className="mt-1 text-sm">Stage: {view.transaction.workflowLabel}</p>
      </section>

      <section className="rounded-lg border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-semibold">Steps</h2>
        <ol className="mt-3 space-y-1 text-sm">
          {view.steps.map((s) => (
            <li key={s.key}>{s.order}. {s.title} <span className="text-[var(--stone)]">({s.status.replace(/_/g, " ")})</span></li>
          ))}
        </ol>
      </section>

      <section className="rounded-lg border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-semibold">Documents from Finekarts</h2>
        {view.documents.length === 0 ? <p className="mt-2 text-sm text-[var(--stone)]">No documents yet.</p> : (
          <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
            {view.documents.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2">
                <span>{d.title} <span className="text-[var(--stone)]">({d.workflowStatus.replace(/_/g, " ")})</span></span>
                {d.currentVersionId ? <button type="button" className="underline" onClick={() => download(d.id)}>Download</button> : <span className="text-[var(--stone)]">Not sent yet</span>}
                {FILLABLE.includes(d.documentType) ? (
                  <span className="flex gap-3">
                    {d.workflowStatus === "signed" ? <span className="text-[var(--stone)]">Signed by the end buyer (view only)</span> : (
                      <>
                        <button type="button" className="underline" onClick={() => makeLink(d.id)}>Link for the end buyer</button>
                        {d.documentType === "spa" ? <button type="button" className="underline" onClick={() => makeLink(d.id, "sign")}>Link for the end buyer to sign</button> : null}
                        <a className="underline" href={`/portal/agent/orders/${orderId}/forms/${d.id}`}>{["loi", "icpo"].includes(d.documentType) ? "Fill (authorized)" : "Read"}</a>
                      </>
                    )}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {Object.entries(linkInfo).map(([docId, info]) => {
          const doc = view.documents.find((x) => x.id === docId);
          return (
            <div key={docId} className="mt-3 rounded border border-[var(--line)] p-3 text-sm">
              <p className="font-medium">{doc?.title}</p>
              {info.url ? (
                <p className="mt-1 break-all">
                  Send this link to the end buyer (works for 72 hours, until {info.expiresAt ? new Date(info.expiresAt).toLocaleString() : ""}):<br />
                  <code>{info.url}</code>
                </p>
              ) : null}
              {info.links?.length ? (
                <ul className="mt-2 text-xs text-[var(--stone)]">
                  {info.links.map((l) => (
                    <li key={l.id}>{l.purpose === "sign" ? "Signature link: " : ""}{l.status === "completed" ? (l.purpose === "sign" ? "Signed by the end buyer" : "Completed by the end buyer") : l.status === "waiting" ? "Waiting for the end buyer" : l.status === "expired" ? "Expired" : "Cancelled"} · opened {l.openCount} time(s) · valid until {new Date(l.expiresAt).toLocaleString()}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </section>

      <section className="rounded-lg border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-semibold">Pass a buyer document to Finekarts</h2>
        <form onSubmit={upload} className="mt-3 grid gap-3 sm:max-w-md">
          <select name="documentType" required className="rounded border border-[var(--line)] p-2 text-sm">
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <input name="title" required placeholder="Title" className="rounded border border-[var(--line)] p-2 text-sm" />
          <input name="file" type="file" required className="text-sm" />
          <button disabled={busy} className="rounded bg-[var(--navy)] px-4 py-2 text-sm text-white">{busy ? "Sending..." : "Send to Finekarts"}</button>
        </form>
        {message ? <p className="mt-2 text-sm text-green-700">{message}</p> : null}
        {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      </section>
    </div>
  );
}
