"use client";

import { useState } from "react";

type Term = { key: string; version: number; title: string; body: string };

/** Shown instead of the portal until the agent or broker accepts every published terms document. */
export function IntermediaryTermsAcceptance({
  terms,
  organizationId,
  kind,
}: {
  terms: Term[];
  organizationId: string;
  kind: "agent" | "broker";
}) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    for (const t of terms) {
      const res = await fetch("/api/terms", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ termsKey: t.key, termsVersion: t.version, organizationId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setBusy(false);
        setError(data.error ?? "Could not record your acceptance. Please try again.");
        return;
      }
    }
    window.location.reload();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--navy)]">Accept the terms to activate your portal</h1>
        <p className="mt-2 text-sm text-[var(--stone)]">
          Your {kind} portal is activated once you have read and accepted the documents below. Your acceptance is recorded
          with the date, time and version.
        </p>
      </div>
      {terms.map((t) => (
        <section key={t.key} className="rounded border border-[var(--line)] p-4">
          <h2 className="font-medium text-[var(--navy)]">{t.title}</h2>
          <div className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap rounded bg-[var(--cream,#faf8f4)] p-3 text-sm leading-relaxed">{t.body}</div>
        </section>
      ))}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>I have read and I accept: {terms.map((t) => t.title).join("; ")}. I am authorized to accept on behalf of my company.</span>
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button type="button" className="btn btn-primary" disabled={!agreed || busy} onClick={accept}>
        {busy ? "Saving…" : "Accept and activate my portal"}
      </button>
    </div>
  );
}
