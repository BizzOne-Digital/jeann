"use client";

import { useState } from "react";

type ProductOption = { id: string; name: string };

/** Records which products one supplier supplies, so the order desk can list the right suppliers for an order. */
export function SupplierProductsEditor({
  supplierId,
  products,
  selected,
}: {
  supplierId: string;
  products: ProductOption[];
  selected: string[];
}) {
  const [chosen, setChosen] = useState<string[]>(selected);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function toggle(id: string) {
    setMessage(null);
    setChosen((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/suppliers/${supplierId}/products`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds: chosen }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save.");
      setMessage(`Saved (${data.count} product${data.count === 1 ? "" : "s"}).`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  if (products.length === 0) return <p className="text-xs text-[var(--stone)]">Add products in Admin, Products first.</p>;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {products.map((p) => (
          <label key={p.id} className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={chosen.includes(p.id)} onChange={() => toggle(p.id)} />
            {p.name}
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className="btn text-xs" disabled={busy} onClick={save}>
          Save products
        </button>
        {message ? <span className="text-xs text-[var(--stone)]">{message}</span> : null}
      </div>
    </div>
  );
}
