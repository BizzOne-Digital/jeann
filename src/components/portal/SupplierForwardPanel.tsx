"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Candidate = { id: string; legalName: string; country: string; suppliesProduct: boolean };

type View = {
  transactionNumber: string;
  productName: string;
  supplierOrder: { id: string; transactionNumber: string; supplierName: string } | null;
  candidates: Candidate[];
  matchingCount: number;
};

/**
 * Staff only. An order starts in the buyer portal (stage 1) and ends in the supplier portal (stage 2). This is the step
 * between them: the verified suppliers the order can be forwarded to, the ones that supply the ordered product first.
 */
export function SupplierForwardPanel({ transactionId }: { transactionId: string }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(() => {
    fetch(`/api/admin/forward-options/${transactionId}`, { credentials: "same-origin" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Unable to load the suppliers.");
        setView(data);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load the suppliers."));
  }, [transactionId]);

  useEffect(() => {
    load();
  }, [load]);

  async function forward(supplier: Candidate) {
    if (!window.confirm(`Forward ${view?.transactionNumber ?? "this order"} to ${supplier.legalName}? The supplier order (stage 2) opens now.`)) return;
    setBusy(supplier.id);
    setError(null);
    try {
      const res = await fetch("/api/admin/procurement", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ supplierOrganizationId: supplier.id, buyerTransactionId: transactionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not forward the order.");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not forward the order.");
    } finally {
      setBusy(null);
    }
  }

  if (!view) return error ? <p className="text-sm text-red-700">{error}</p> : null;

  if (view.supplierOrder) {
    return (
      <section className="rounded-lg border border-green-200 bg-green-50 p-5 text-sm">
        <h2 className="font-semibold text-[var(--navy)]">Forwarded to the supplier (stage 2)</h2>
        <p className="mt-1 text-green-900">
          This order is now {view.supplierOrder.transactionNumber}
          {view.supplierOrder.supplierName ? ` with ${view.supplierOrder.supplierName}` : ""}.{" "}
          <Link className="underline" href={`/workspace/transactions/${view.supplierOrder.id}`}>
            Open the supplier order
          </Link>
        </p>
      </section>
    );
  }

  const matching = view.candidates.filter((c) => c.suppliesProduct);
  const others = view.candidates.filter((c) => !c.suppliesProduct);
  const shown = showAll || matching.length === 0 ? view.candidates : matching;

  return (
    <section className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-5">
      <div>
        <h2 className="font-semibold text-[var(--navy)]">Forward this order to a verified supplier</h2>
        <p className="mt-1 text-xs text-[var(--stone)]">
          {view.productName ? `Product: ${view.productName}. ` : ""}
          {view.candidates.length === 0
            ? "There is no verified supplier yet. Verify a supplier in Supplier Organizations first."
            : matching.length
              ? `${matching.length} verified supplier${matching.length === 1 ? "" : "s"} supply${matching.length === 1 ? "s" : ""} this product.`
              : "No verified supplier is recorded for this product yet, so all verified suppliers are listed. Record the supplier's products in Supplier Organizations to narrow this list."}
        </p>
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {shown.length ? (
        <ul className="divide-y divide-amber-200 text-sm">
          {shown.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span>
                <span className="font-medium text-[var(--navy)]">{c.legalName}</span>{" "}
                <span className="text-xs text-[var(--stone)]">{c.country}</span>
                {c.suppliesProduct ? <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800">Supplies this product</span> : null}
              </span>
              <button type="button" className="btn btn-primary text-xs" disabled={busy !== null} onClick={() => forward(c)}>
                {busy === c.id ? "Forwarding…" : "Forward to this supplier"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {matching.length > 0 && others.length > 0 ? (
        <button type="button" className="text-xs underline" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show only the suppliers of this product" : `Show all ${view.candidates.length} verified suppliers`}
        </button>
      ) : null}
    </section>
  );
}
