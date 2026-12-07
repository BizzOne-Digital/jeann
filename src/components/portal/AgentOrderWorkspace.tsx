"use client";

import { useCallback, useEffect, useState } from "react";

type View = {
  transaction: { id: string; transactionNumber: string; workflowLabel: string };
  steps: { key: string; order: number; title: string; status: string }[];
  documents: { id: string; title: string; documentType: string; workflowStatus: string; currentVersionId: string | null; createdAt: string }[];
};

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

  const load = useCallback(async () => {
    const res = await fetch(`/api/portal/agent/orders/${orderId}`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "This order could not be opened.");
    setView(data);
  }, [orderId]);
  useEffect(() => { void load(); }, [load]);

  async function download(docId: string) {
    const res = await fetch(`/api/portal/agent/orders/${orderId}/documents/${docId}/download`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? "Download failed.");
    window.location.href = data.url;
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
        <p className="text-sm text-[var(--stone)]">Order number</p>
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
              </li>
            ))}
          </ul>
        )}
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
