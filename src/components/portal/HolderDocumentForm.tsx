"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { renderTemplateRich } from "@/lib/contracts/template-merge";
import { richTextToHtml } from "@/lib/documents/rich-text";
import { holderFieldsOf, type HolderBlock } from "@/lib/documents/holder-form";

type Copy = { id: string; version: number; status: string; createdAt?: string; submittedAt?: string | null; byYou: boolean };
type FormData = {
  documentId: string;
  transactionNumber: string;
  title: string;
  documentType: string;
  fillable: boolean;
  readOnlyReason: string;
  blocks: HolderBlock[];
  values: Record<string, string>;
  labels: Record<string, string>;
  fields: { key: string; label: string; context: string; long: boolean }[];
  workflowStatus: string;
  kind: "buyer" | "agent";
  copies: Copy[];
};

const STATUS_TEXT: Record<string, string> = {
  draft: "Draft",
  submitted: "Sent to Finekarts, waiting for review",
  approved: "Approved by Finekarts",
  changes_requested: "Finekarts asked for changes",
  rejected: "Rejected",
  sent: "Released to you by Finekarts",
  signed: "Signed",
  superseded: "Replaced by a newer copy",
};

/**
 * The whole document, with the account holder's red parts as boxes, the fixed text locked, a live preview of the finished
 * document, a submit to Finekarts, and a download of every copy this organization has submitted.
 */
export function HolderDocumentForm({ apiBase, backHref, authorizationNotice }: { apiBase: string; backHref: string; authorizationNotice?: string }) {
  const [form, setForm] = useState<FormData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [missingKeys, setMissingKeys] = useState<string[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(apiBase, { cache: "no-store", credentials: "same-origin" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return setLoadError(j.error ?? "This document could not be opened.");
    setForm(j);
  }, [apiBase]);
  useEffect(() => {
    void load();
  }, [load]);

  const values = useMemo(() => {
    const v: Record<string, string> = { ...(form?.values ?? {}) };
    for (const [k, x] of Object.entries(edits)) {
      if (x.trim()) v[k] = x;
      else delete v[k];
    }
    return v;
  }, [form, edits]);
  const fields = useMemo(() => form?.fields ?? holderFieldsOf(form?.blocks ?? [], form?.labels ?? {}), [form]);
  const missing = fields.filter((f) => !values[f.key]?.trim());
  const previewHtml = useMemo(() => (form ? richTextToHtml(renderTemplateRich(form.blocks, values)) : ""), [form, values]);

  async function submit() {
    setError("");
    setNotice("");
    setMissingKeys([]);
    if (missing.length) {
      setMissingKeys(missing.map((m) => m.key));
      setError("Please complete: " + missing.map((m) => m.label).join(", ") + ".");
      return;
    }
    setBusy(true);
    const typed = Object.fromEntries(Object.entries(edits).filter(([, v]) => v.trim()));
    const res = await fetch(apiBase, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ values: typed, ...(authorizationNotice ? { authorized } : {}) }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(j.error ?? "Something went wrong.");
      setMissingKeys(j.missing ?? []);
      return;
    }
    setEdits({});
    setNotice("Submitted. Finekarts has your completed document and will review it. Your copy is below.");
    await load();
  }

  async function download(versionId: string) {
    setError("");
    const res = await fetch(`${apiBase}/download?versionId=${encodeURIComponent(versionId)}`, { credentials: "same-origin" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.url) return setError(j.error ?? "The copy could not be downloaded.");
    window.location.href = j.url;
  }

  if (loadError && !form) return <p className="text-sm text-red-700">{loadError}</p>;
  if (!form) return <p className="text-sm text-[var(--stone)]">Loading...</p>;

  return (
    <div className="space-y-5">
      <a className="text-sm underline" href={backHref}>
        Back
      </a>
      <div>
        <h2 className="text-lg font-semibold text-[var(--navy)]">{form.title}</h2>
        <p className="text-xs text-[var(--stone)]">Order {form.transactionNumber}</p>
      </div>

      {!form.fillable ? <p className="rounded border border-[var(--line)] bg-white p-3 text-sm">{form.readOnlyReason}</p> : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {form.fillable ? (
          <section className="space-y-3 rounded-lg border border-[var(--line)] bg-white p-4">
            <h3 className="font-semibold text-[var(--navy)]">The red parts you fill ({fields.length - missing.length} of {fields.length} done)</h3>
            <p className="text-xs text-[var(--stone)]">The black text is fixed and only Finekarts can change it. The preview on the right updates as you type.</p>
            {fields.length === 0 ? <p className="text-sm">Nothing in this document is left for you to fill.</p> : null}
            {fields.map((f) => (
              <label key={f.key} className="block text-sm">
                <span className={missingKeys.includes(f.key) ? "font-medium text-red-700" : "font-medium"}>{f.label}</span>
                {f.context ? <span className="block text-xs text-[var(--stone)]">{f.context}</span> : null}
                {f.long ? (
                  <textarea
                    className="field mt-1 min-h-20"
                    value={edits[f.key] ?? form.values[f.key] ?? ""}
                    maxLength={1500}
                    onChange={(e) => setEdits({ ...edits, [f.key]: e.target.value })}
                  />
                ) : (
                  <input
                    className="field mt-1"
                    value={edits[f.key] ?? form.values[f.key] ?? ""}
                    maxLength={300}
                    onChange={(e) => setEdits({ ...edits, [f.key]: e.target.value })}
                  />
                )}
              </label>
            ))}
            {authorizationNotice ? (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} className="mt-1" />
                {authorizationNotice}
              </label>
            ) : null}
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
            {notice ? <p className="text-sm text-green-800">{notice}</p> : null}
            <button type="button" className="btn btn-primary" disabled={busy || (Boolean(authorizationNotice) && !authorized)} onClick={submit}>
              {busy ? "Submitting..." : "Submit to Finekarts"}
            </button>
          </section>
        ) : null}

        <section className={form.fillable ? "" : "lg:col-span-2"}>
          <h3 className="mb-2 font-semibold text-[var(--navy)]">Preview of the whole document</h3>
          <div
            className="max-h-[70vh] overflow-auto rounded-lg border border-[var(--line)] bg-white p-5 text-sm leading-relaxed [&_.red]:text-red-700"
            // The wording comes from templates managed by Finekarts managers, rendered by the same safe converter as the admin preview.
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </section>
      </div>

      <section className="space-y-2 rounded-lg border border-[var(--line)] bg-white p-4">
        <h3 className="font-semibold text-[var(--navy)]">Your copies</h3>
        {form.copies.length === 0 ? (
          <p className="text-sm text-[var(--stone)]">You have not submitted this document yet. After you submit, a copy appears here to download.</p>
        ) : (
          <ul className="divide-y divide-[var(--line)] text-sm">
            {form.copies.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  Version {c.version}: {STATUS_TEXT[c.status] ?? c.status}
                  {c.submittedAt ? ` (${new Date(c.submittedAt).toLocaleString()})` : ""}
                </span>
                <button type="button" className="btn text-xs" onClick={() => download(c.id)}>
                  Download copy (PDF)
                </button>
              </li>
            ))}
          </ul>
        )}
        {!form.fillable && error ? <p className="text-sm text-red-700">{error}</p> : null}
      </section>
    </div>
  );
}
