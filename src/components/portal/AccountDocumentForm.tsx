"use client";

import { useCallback, useEffect, useState } from "react";

type Segment = { text: string; red: boolean };
type Field = { key: string; label: string; value: string; multiline: boolean };
type FormView = {
  title?: string;
  fillable: boolean;
  lines: Segment[][];
  fields: Field[];
  missing: Field[];
  staffParts: string[];
};

/**
 * Read the whole document, fill only the red parts that are yours, preview it, and submit. The black text cannot be
 * changed here. Anything missing is named in the message before anything is sent.
 */
export function AccountDocumentForm({ apiUrl, backHref, submittedMessage, authorizationNotice }: { apiUrl: string; backHref?: string; submittedMessage?: string; authorizationNotice?: string }) {
  const [authorized, setAuthorized] = useState(false);
  const [view, setView] = useState<FormView | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [highlight, setHighlight] = useState<string[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(apiUrl, { cache: "no-store", credentials: "same-origin" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return setError(j.error ?? "This document could not be opened.");
    setView(j);
    setValues(Object.fromEntries((j.fields as Field[]).map((f) => [f.key, f.value])));
  }, [apiUrl]);
  useEffect(() => { void load(); }, [load]);

  async function send(action: "preview" | "submit") {
    setBusy(true); setError(""); setNotice(""); setHighlight([]);
    const res = await fetch(apiUrl, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, values, ...(authorizationNotice ? { authorized } : {}) }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (j.lines) setView(j);
    if (!res.ok) {
      setError(j.error ?? "Something went wrong.");
      setHighlight(((j.missing as Field[] | undefined) ?? []).map((f) => f.key));
      return;
    }
    setNotice(action === "submit" ? (submittedMessage ?? "Your parts of the document were sent to Finekarts.") : "This is how the document looks with your entries. Nothing has been sent.");
  }

  if (error && !view) return <p className="text-sm text-red-700">{error}</p>;
  if (!view) return <p className="text-sm text-[var(--stone)]">Loading...</p>;

  return (
    <div className="space-y-5">
      {backHref ? <a className="text-sm underline" href={backHref}>Back</a> : null}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <article className="rounded-lg border border-[var(--line)] bg-white p-5 text-sm leading-relaxed">
          <h2 className="mb-3 font-semibold text-[var(--navy)]">{view.title ?? "Document"}</h2>
          {view.lines.map((segs, i) => (
            <p key={i} className="min-h-[1em] whitespace-pre-wrap">
              {segs.map((s, j) => (s.red ? <span key={j} className="font-medium text-red-600">{s.text}</span> : <span key={j}>{s.text}</span>))}
            </p>
          ))}
        </article>

        <aside className="space-y-3 rounded-lg border border-[var(--line)] bg-white p-5 text-sm lg:sticky lg:top-4 lg:self-start">
          <h3 className="font-semibold text-[var(--navy)]">Your parts (shown in red)</h3>
          {!view.fillable ? <p className="text-[var(--stone)]">Finekarts has edited this document, so it is read-only here.</p> : null}
          {view.fillable && view.fields.length === 0 ? <p className="text-[var(--stone)]">Nothing is left for you to fill in this document.</p> : null}
          {view.fillable
            ? view.fields.map((f) => (
                <label key={f.key} className="block">
                  <span className={highlight.includes(f.key) ? "font-medium text-red-700" : ""}>{f.label}</span>
                  {f.multiline ? (
                    <textarea className="field mt-1" rows={3} value={values[f.key] ?? ""} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
                  ) : (
                    <input className="field mt-1" value={values[f.key] ?? ""} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
                  )}
                </label>
              ))
            : null}
          {view.staffParts.length ? (
            <p className="text-xs text-[var(--stone)]">Finekarts completes: {view.staffParts.join(", ")}.</p>
          ) : null}
          {view.fillable && authorizationNotice ? (
            <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} className="mt-0.5" />
              <span>{authorizationNotice}</span>
            </label>
          ) : null}
          {view.fillable ? (
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" disabled={busy} onClick={() => send("preview")} className="btn">Preview</button>
              <button type="button" disabled={busy} onClick={() => send("submit")} className="btn btn-primary">Submit to Finekarts</button>
            </div>
          ) : null}
          {error ? <p className="text-red-700">{error}</p> : null}
          {notice ? <p className="text-green-700">{notice}</p> : null}
        </aside>
      </div>
    </div>
  );
}
