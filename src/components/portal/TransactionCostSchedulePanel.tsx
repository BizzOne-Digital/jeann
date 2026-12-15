"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  COST_CATEGORIES,
  COST_LINES,
  DEFAULT_COST_PARAMS,
  autoSelection,
  computeCostSchedule,
  type CostLineInput,
  type CostParams,
  type LogisticsController,
} from "@/lib/transactions/cost-schedule";

const usd = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Staff only: the services this transaction uses (the client's fee schedule). Tick what applies, change a rate or a
 * quantity if this transaction differs, and the total follows. Buyers, suppliers, agents and brokers never see it.
 */
export function TransactionCostSchedulePanel({ transactionId }: { transactionId: string }) {
  const base = `/api/transactions/${transactionId}/cost-schedule`;
  const [params, setParams] = useState<CostParams>(DEFAULT_COST_PARAMS);
  const [inputs, setInputs] = useState<Record<string, CostLineInput>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(() => {
    fetch(base, { credentials: "same-origin" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Unable to load the cost schedule.");
        setParams(data.params);
        setInputs(Object.fromEntries((data.inputs as CostLineInput[]).map((i) => [i.code, i])));
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load the cost schedule."))
      .finally(() => setLoading(false));
  }, [base]);

  useEffect(load, [load]);

  const result = useMemo(() => computeCostSchedule(params, Object.values(inputs)), [params, inputs]);

  function change(next: Partial<CostParams>) {
    setParams((p) => ({ ...p, ...next }));
    setDirty(true);
    setMessage(null);
  }

  /** Entering the product price per MT updates the base commodity cost (and every total) at once. */
  function setPrice(value: string) {
    const n = value === "" ? undefined : Number(value);
    setInputs((prev) => {
      if (!prev["PRD-01"]?.unitFee) return prev;
      return { ...prev, "PRD-01": { ...prev["PRD-01"], unitFee: undefined } };
    });
    change({ productPricePerMt: n !== undefined && Number.isFinite(n) && n >= 0 ? n : undefined });
  }

  /** The lines that follow the logistics controller are reset so they follow the new choice. */
  function changeController(controller: LogisticsController) {
    const auto = new Set(Object.keys(autoSelection(controller)));
    setInputs((prev) => {
      const next = { ...prev };
      for (const code of auto) if (next[code]) next[code] = { ...next[code], selected: undefined };
      return next;
    });
    change({ logisticsController: controller });
  }

  function setLine(code: string, patch: Partial<CostLineInput>) {
    setInputs((prev) => ({ ...prev, [code]: { ...prev[code], code, ...patch } }));
    setDirty(true);
    setMessage(null);
  }

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(base, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...params, productPricePerMt: params.productPricePerMt ?? null, lines: Object.values(inputs) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save.");
      setDirty(false);
      setMessage("Saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="text-sm text-[var(--stone)]">Loading…</p>;

  const num = (v: string) => (v === "" ? 0 : Number(v));

  return (
    <div className="space-y-5">
      <p className="text-sm text-[var(--stone)]">
        Staff only. The amounts shown are examples. Enter the product price per MT and the real rates of this transaction and the totals update. Tick only the services used on this transaction.
        Actual payments (what is due and paid) stay in the Fees and payments tab.
      </p>

      <section className="grid gap-3 rounded-lg border border-[var(--line)] bg-white p-4 sm:grid-cols-4">
        <label className="label sm:col-span-2">
          Product price per MT (USD)
          <input
            className="field mt-1 w-full"
            type="number"
            min="0"
            step="0.01"
            value={params.productPricePerMt ?? ""}
            placeholder="Example rate until you enter the price"
            onChange={(e) => setPrice(e.target.value)}
          />
          <span className="mt-1 block text-xs font-normal normal-case tracking-normal text-[var(--stone)]">
            The base commodity cost follows this price automatically.
          </span>
        </label>
        <label className="label sm:col-span-2">
          Logistics, quick setup
          <select className="field mt-1 w-full" value={params.logisticsController} onChange={(e) => changeController(e.target.value as LogisticsController)}>
            <option value="supplier">Supplier provides the CIF package</option>
            <option value="own">We hire the logistics company (FOB package and freight paid separately)</option>
            <option value="none">Product only, no logistics</option>
          </select>
          <span className="mt-1 block text-xs font-normal normal-case tracking-normal text-[var(--stone)]">
            This only sets the starting ticks. The FOB and CIF packages and every other line can be ticked or left out one by one below.
          </span>
        </label>
        <label className="label">
          Containers (20&apos; FCL)
          <input className="field mt-1 w-full" type="number" min="0" value={params.containers} onChange={(e) => change({ containers: num(e.target.value) })} />
        </label>
        <label className="label">
          Net payload per container (MT)
          <input className="field mt-1 w-full" type="number" min="0" value={params.payloadPerContainer} onChange={(e) => change({ payloadPerContainer: num(e.target.value) })} />
        </label>
        <label className="label">
          Number of transactions
          <input className="field mt-1 w-full" type="number" min="1" value={params.numberOfTransactions} onChange={(e) => change({ numberOfTransactions: Math.max(1, Math.round(num(e.target.value))) })} />
        </label>
        <p className="text-sm sm:col-span-4">
          Volume: <strong>{result.volumePerTxnMt} MT</strong> per transaction{params.numberOfTransactions > 1 ? `, ${result.volumeAllMt} MT in all` : ""}.
        </p>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-[var(--line)] bg-white p-4">
          <p className="text-xs text-[var(--stone)]">Per transaction</p>
          <p className="text-xl font-semibold text-[var(--navy)]">USD {usd(result.totalPerTxn)}</p>
        </div>
        <div className="rounded-lg border border-[var(--line)] bg-white p-4">
          <p className="text-xs text-[var(--stone)]">Entire cost{params.numberOfTransactions > 1 ? ` (${params.numberOfTransactions} transactions)` : ""}</p>
          <p className="text-xl font-semibold text-[var(--navy)]">USD {usd(result.totalEntire)}</p>
        </div>
        <div className="rounded-lg border border-[var(--line)] bg-white p-4">
          <p className="text-xs text-[var(--stone)]">All-in cost per MT</p>
          <p className="text-xl font-semibold text-[var(--navy)]">USD {usd(result.perMt)}</p>
        </div>
      </section>

      <div className="table-scroll rounded-lg border border-[var(--line)] bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] bg-[var(--cream)]/60 text-xs uppercase tracking-wide text-[var(--stone)]">
            <tr>
              <th className="px-3 py-2">Use</th>
              <th className="px-3 py-2">Code</th>
              <th className="px-3 py-2">Service</th>
              <th className="px-3 py-2">Basis</th>
              <th className="px-3 py-2">Unit fee (USD)</th>
              <th className="px-3 py-2">Qty</th>
              <th className="px-3 py-2 text-right">Cost (USD)</th>
            </tr>
          </thead>
          <tbody>
            {COST_CATEGORIES.map((category) => {
              const rows = result.lines.filter((l) => l.category === category);
              if (!rows.length) return null;
              const summary = result.byCategory.find((c) => c.category === category);
              return (
                <FragmentRows key={category} title={category} total={summary?.perTxn ?? 0}>
                  {rows.map((l) => {
                    const def = COST_LINES.find((d) => d.code === l.code)!;
                    const derived = def.basis !== "fixed";
                    return (
                      <tr key={l.code} className={`border-b border-[var(--line)] ${l.selected ? "" : "text-[var(--stone)]"}`}>
                        <td className="px-3 py-2">
                          <input type="checkbox" checked={l.selected} onChange={(e) => setLine(l.code, { selected: e.target.checked })} aria-label={`Use ${l.code}`} />
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">{l.code}</td>
                        <td className="px-3 py-2">
                          {l.label}
                          <span className="block text-xs text-[var(--stone)]">{l.note}</span>
                        </td>
                        <td className="px-3 py-2">{l.basisLabel}</td>
                        <td className="px-3 py-2">
                          <input
                            className="field w-24"
                            type="number"
                            min="0"
                            step="0.01"
                            value={l.unitFee}
                            onChange={(e) => (l.code === "PRD-01" ? setPrice(e.target.value) : setLine(l.code, { unitFee: num(e.target.value) }))}
                          />
                        </td>
                        <td className="px-3 py-2">
                          {derived ? (
                            l.qty
                          ) : (
                            <input className="field w-16" type="number" min="0" value={l.qty} onChange={(e) => setLine(l.code, { qty: num(e.target.value) })} />
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">{l.selected ? usd(l.perTxn) : "—"}</td>
                      </tr>
                    );
                  })}
                </FragmentRows>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy || !dirty}>
          {busy ? "Saving…" : "Save cost schedule"}
        </button>
        {message ? <span className="text-sm text-green-700">{message}</span> : null}
        {error ? <span className="text-sm text-red-700">{error}</span> : null}
      </div>
    </div>
  );
}

function FragmentRows({ title, total, children }: { title: string; total: number; children: React.ReactNode }) {
  return (
    <>
      <tr className="bg-[var(--cream)]/40">
        <td colSpan={6} className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--navy)]">
          {title}
        </td>
        <td className="px-3 py-2 text-right text-xs font-semibold text-[var(--navy)]">{usd(total)}</td>
      </tr>
      {children}
    </>
  );
}
