"use client";

import { useState } from "react";

/** One button that adds the standard crude and refined oils with their codes and HS headings, as drafts. */
export function StandardOilsLoader() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/products/standard-oils", { method: "POST", credentials: "same-origin" });
      const data = (await res.json().catch(() => ({}))) as { error?: string; created?: string[]; updated?: string[]; skipped?: string[] };
      if (!res.ok) throw new Error(data.error ?? "Could not add the oils.");
      setMessage(
        `Added ${data.created?.length ?? 0} products, completed the code of ${data.updated?.length ?? 0}` +
          (data.skipped?.length ? `, skipped: ${data.skipped.join("; ")}` : "") +
          ". Reloading.",
      );
      window.setTimeout(() => window.location.reload(), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-[var(--line)] bg-white p-4">
      <h2 className="font-semibold text-[var(--navy)]">Standard edible oils</h2>
      <p className="mt-1 text-sm text-[var(--stone)]">
        Adds crude and refined palm, soybean, sunflower, canola, rapeseed, coconut, corn, palm kernel and cottonseed oil, each with its code
        (for example CPO, RPO) and HS heading. They are added as drafts. Products you already have are not changed, only an empty code
        or HS code is filled in.
      </p>
      <button type="button" className="btn btn-primary mt-3 text-sm" onClick={load} disabled={busy}>
        {busy ? "Adding…" : "Add the standard oils"}
      </button>
      {message ? <p className="mt-2 text-sm text-green-700">{message}</p> : null}
      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
    </section>
  );
}
