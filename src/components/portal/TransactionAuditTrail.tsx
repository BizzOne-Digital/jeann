"use client";

import { useCallback, useEffect, useState } from "react";

type Ev = {
  id: string; sequence: number; occurredAt: string; actorName: string | null; actorRole: string | null; action: string; module: string | null;
  stage: string | null; targetType: string | null; targetId: string | null; result: string; failureReason: string | null; reason: string | null;
  before: unknown; after: unknown; details: unknown; previousEventHash: string | null; eventHash: string | null;
};
type Verify = { ok: boolean; checked: number; problems: { sequence: number | null; problem: string }[]; verifiedAt: string };

/** One order's audit trail: a table opened layer by layer (press a row for its details), filters, integrity check, and CSV. */
export function TransactionAuditTrail({ transactionId }: { transactionId: string }) {
  const api = `/api/admin/transactions/${transactionId}/audit`;
  const [items, setItems] = useState<Ev[]>([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  const [master, setMaster] = useState("");
  const [f, setF] = useState({ action: "", module: "", dateFrom: "", dateTo: "", result: "" });
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [verify, setVerify] = useState<Verify | null>(null);
  const [busy, setBusy] = useState(false);

  const qs = useCallback((extra: Record<string, string> = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, ...extra })) if (v) p.set(k, v);
    return p.toString();
  }, [f]);

  const load = useCallback(async (after = 0) => {
    setError("");
    const res = await fetch(`${api}?${qs(after ? { after: String(after) } : {})}`, { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return setError(j.error ?? "The audit trail could not be opened.");
    setMaster(j.masterTransactionId); setTotal(j.total); setNext(j.nextAfter);
    setItems((prev) => (after ? [...prev, ...j.items] : j.items));
  }, [api, qs]);
  useEffect(() => { void load(0); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function check() {
    setBusy(true); setVerify(null);
    const res = await fetch(`${api}?verify=1`, { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(j.error ?? "The check could not run.");
    setVerify(j);
  }
  async function copyCsv() {
    setBusy(true); setNote(""); setError("");
    const res = await fetch(`${api}?${qs({ format: "csv" })}`);
    if (!res.ok) { setBusy(false); return setError("The export could not be created."); }
    await navigator.clipboard.writeText(await res.text());
    setBusy(false); setNote("The whole file was copied as CSV. Paste it into a spreadsheet.");
  }
  const input = "rounded border border-[var(--line)] p-2 text-sm";
  return (
    <div className="grid gap-4">
      <div className="rounded border border-[var(--line)] bg-white p-4 text-sm">
        <p><b>{master || "Order"}</b> - {total} event(s){verify ? "" : ""}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input className={input} placeholder="Action contains..." value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} />
          <input className={input} placeholder="Module (e.g. DOCUMENT)" value={f.module} onChange={(e) => setF({ ...f, module: e.target.value })} />
          <input className={input} type="date" value={f.dateFrom} onChange={(e) => setF({ ...f, dateFrom: e.target.value })} aria-label="From" />
          <input className={input} type="date" value={f.dateTo} onChange={(e) => setF({ ...f, dateTo: e.target.value })} aria-label="To" />
          <select className={input} value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}>
            <option value="">All results</option><option value="success">Success</option><option value="failure">Failure</option>
          </select>
          <button type="button" className="rounded bg-[var(--navy)] px-3 py-2 text-white" onClick={() => load(0)}>Apply</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-4">
          <button type="button" disabled={busy} className="underline" onClick={copyCsv}>Copy the whole file (CSV)</button>
          <a className="underline" href={`${api}?${qs({ format: "pdf" })}`}>Download PDF</a>
          <a className="underline" href={`${api}?${qs({ format: "csv" })}`}>Download CSV</a>
          <a className="underline" href={`${api}?${qs({ format: "json" })}`}>Download JSON</a>
          <button type="button" disabled={busy} className="underline" onClick={check}>Check integrity</button>
        </div>
        {note ? <p className="mt-2 text-green-700">{note}</p> : null}
        {verify ? (
          <p className={`mt-2 ${verify.ok ? "text-green-700" : "text-red-700"}`}>
            {verify.ok ? `Integrity check passed: ${verify.checked} events, no change, gap or reordering found.` : `Integrity check FAILED: ${verify.problems.map((p) => `event ${p.sequence}: ${p.problem.replace(/_/g, " ")}`).join("; ")}`}
          </p>
        ) : null}
        {error ? <p className="mt-2 text-red-700">{error}</p> : null}
      </div>

      <div className="overflow-x-auto rounded border border-[var(--line)] bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-[var(--line)]/30"><tr><th className="p-2">#</th><th className="p-2">Date and time</th><th className="p-2">Who</th><th className="p-2">Action</th><th className="p-2">Module</th><th className="p-2">Result</th></tr></thead>
          <tbody>
            {items.map((e) => (
              <FragmentRow key={e.id} e={e} open={open === e.id} toggle={() => setOpen(open === e.id ? null : e.id)} />
            ))}
            {items.length === 0 ? <tr><td className="p-3 text-[var(--stone)]" colSpan={6}>No events.</td></tr> : null}
          </tbody>
        </table>
      </div>
      {next ? <button type="button" className="w-fit rounded border border-[var(--line)] px-4 py-2 text-sm" onClick={() => load(next)}>Load more</button> : null}
    </div>
  );
}

function FragmentRow({ e, open, toggle }: { e: Ev; open: boolean; toggle: () => void }) {
  return (
    <>
      <tr className="cursor-pointer border-t border-[var(--line)] hover:bg-[var(--line)]/20" onClick={toggle}>
        <td className="p-2">{e.sequence}</td>
        <td className="p-2 whitespace-nowrap">{new Date(e.occurredAt).toLocaleString()}</td>
        <td className="p-2">{e.actorName ?? "System"}{e.actorRole ? <span className="text-[var(--stone)]"> ({e.actorRole.replace(/_/g, " ")})</span> : null}</td>
        <td className="p-2">{e.action}</td>
        <td className="p-2">{e.module}</td>
        <td className="p-2">{e.result}</td>
      </tr>
      {open ? (
        <tr className="bg-[var(--line)]/10"><td className="p-3 text-xs" colSpan={6}>
          <dl className="grid gap-1 sm:grid-cols-[10rem_1fr]">
            <dt>Stage</dt><dd>{e.stage ?? "-"}</dd>
            <dt>Target</dt><dd>{e.targetType ?? "-"} {e.targetId ?? ""}</dd>
            {e.reason ? (<><dt>Reason</dt><dd>{e.reason}</dd></>) : null}
            {e.failureReason ? (<><dt>Failure</dt><dd>{e.failureReason}</dd></>) : null}
            <dt>Before</dt><dd><code>{e.before ? JSON.stringify(e.before) : "-"}</code></dd>
            <dt>After</dt><dd><code>{e.after ? JSON.stringify(e.after) : "-"}</code></dd>
            <dt>Details</dt><dd><code className="break-all">{e.details ? JSON.stringify(e.details) : "-"}</code></dd>
            <dt>Event hash</dt><dd className="break-all">{e.eventHash ?? "-"}</dd>
            <dt>Previous hash</dt><dd className="break-all">{e.previousEventHash ?? "-"}</dd>
          </dl>
        </td></tr>
      ) : null}
    </>
  );
}
