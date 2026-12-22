"use client";

import { FormEvent, useState } from "react";

/** The agent submits the end buyer's LOI or ICPO. The agent does not sign; the buyer signs. */
export function AgentDealForm({ kind = "agent", products = [] }: { kind?: "agent" | "broker"; products?: { name: string; code: string }[] }) {
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"upload" | "create">("upload");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/portal/${kind}/deals`, {
        method: "POST",
        body: new FormData(form),
        credentials: "same-origin",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; reference?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not submit. Please try again.");
      setMessage(`Submitted. Your reference is ${data.reference}. Finekarts will review it.`);
      form.reset();
      setMode("upload");
      window.setTimeout(() => window.location.reload(), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-lg border border-[var(--line)] bg-white p-5 md:grid-cols-2">
      <p className="text-sm text-[var(--stone)] md:col-span-2">
        {kind === "broker"
          ? "Introduce a buyer and a supplier by submitting the buyer's LOI or ICPO. A broker is neutral and is not a party to the contract. The buyer signs, not the broker."
          : "Submit your principal's LOI or ICPO. You act for one principal, the end buyer, and pass documents between Finekarts and that buyer. The buyer signs, not the agent."}{" "}
        The LOI is optional: once the SCO has been reviewed, you can go straight to the ICPO.
      </p>
      <label className="label">
        <span>Buyer company</span>
        <input className="field mt-1" name="buyerCompanyName" required minLength={2} maxLength={200} />
      </label>
      <label className="label">
        <span>Buyer contact name</span>
        <input className="field mt-1" name="buyerContactName" maxLength={120} />
      </label>
      <label className="label">
        <span>Buyer email</span>
        <input className="field mt-1" name="buyerEmail" type="email" maxLength={254} />
      </label>
      <label className="label">
        <span>Buyer phone</span>
        <input className="field mt-1" name="buyerPhone" maxLength={40} />
      </label>
      <label className="label">
        <span>Buyer country</span>
        <input className="field mt-1" name="buyerCountry" maxLength={120} />
      </label>
      {kind === "broker" ? (
        <>
          <label className="label">
            <span>Supplier company</span>
            <input className="field mt-1" name="supplierCompanyName" required minLength={2} maxLength={200} />
          </label>
          <label className="label">
            <span>Supplier contact name</span>
            <input className="field mt-1" name="supplierContactName" maxLength={120} />
          </label>
        </>
      ) : null}
      <label className="label">
        <span>Product</span>
        {products.length > 0 ? (
          <select className="field mt-1" name="productName" required defaultValue="">
            <option value="" disabled>Choose the product</option>
            {products.map((p) => (
              <option key={p.code} value={p.name}>{p.name} ({p.code})</option>
            ))}
          </select>
        ) : (
          <input className="field mt-1" name="productName" required minLength={2} maxLength={200} />
        )}
      </label>
      <label className="label">
        <span>Quantity</span>
        <input className="field mt-1" name="quantity" maxLength={80} />
      </label>
      <label className="label">
        <span>Document type</span>
        <select className="field mt-1" name="documentType" defaultValue="loi">
          <option value="loi">LOI (Letter of Intent)</option>
          <option value="icpo">ICPO</option>
        </select>
      </label>
      <label className="label md:col-span-2">
        <span>Notes for Finekarts</span>
        <textarea className="field mt-1 min-h-20" name="notes" maxLength={4000} />
      </label>
      <fieldset className="md:col-span-2">
        <legend className="label">What do you want to do?</legend>
        <div className="mt-2 flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="mode" value="upload" checked={mode === "upload"} onChange={() => setMode("upload")} />
            Post the LOI or ICPO I received from the buyer
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="mode" value="create" checked={mode === "create"} onChange={() => setMode("create")} />
            Create a new one here
          </label>
        </div>
      </fieldset>
      {mode === "upload" ? (
        <label className="label md:col-span-2">
          <span>LOI or ICPO file (PDF, Word or image, 10 MB maximum)</span>
          <input className="field mt-1 text-sm" name="file" type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" required />
        </label>
      ) : (
        <p className="text-sm text-[var(--stone)] md:col-span-2">
          We prepare the selected document as a PDF from the details above. The end buyer reviews and signs it.
        </p>
      )}
      <div className="md:col-span-2">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Submitting…" : "Submit to Finekarts"}
        </button>
        {message ? <p className="mt-3 text-sm text-green-700">{message}</p> : null}
        {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
      </div>
    </form>
  );
}
