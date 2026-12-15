"use client";

import { useCallback, useEffect, useState } from "react";

type Ev = {
  id: string; sequence: number; occurredAt: string; actorName: string | null; actorRole: string | null; eventType: string; action: string; module: string | null;
  stage: string | null; targetType: string | null; targetId: string | null; result: string; failureReason: string | null; reason: string | null;
  before: unknown; after: unknown; details: unknown; previousEventHash: string | null; eventHash: string | null;
};
type Verify = { ok: boolean; checked: number; problems: { sequence: number | null; problem: string }[]; verifiedAt: string };

/** One order's audit trail: a table opened layer by layer (press a row for its details), filters, integrity check, and CSV. */
export function TransactionAuditTrail({ transactionId }: { transactionId: string }) {
  const api = `/api/admin/transactions/${transactionId}/audit`;
  const [items, setItems] = useState<Ev[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [jump, setJump] = useState("");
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

  const load = useCallback(async (p = 1, size = pageSize) => {
    setError(""); setOpen(null);
    const res = await fetch(`${api}?${qs({ page: String(p), pageSize: String(size) })}`, { cache: "no-store" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return setError(j.error ?? "The audit trail could not be opened.");
    setMaster(j.masterTransactionId); setTotal(j.total); setPage(j.page); setPages(j.totalPages); setPageSize(j.pageSize);
    setItems(j.items);
  }, [api, qs, pageSize]);
  useEffect(() => { void load(1); }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
        <p>Master Transaction ID: <b>{master || "-"}</b> - {total} event(s){verify ? "" : ""}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input className={input} placeholder="Action contains..." value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} />
          <input className={input} placeholder="Module (e.g. DOCUMENT)" value={f.module} onChange={(e) => setF({ ...f, module: e.target.value })} />
          <input className={input} type="date" value={f.dateFrom} onChange={(e) => setF({ ...f, dateFrom: e.target.value })} aria-label="From" />
          <input className={input} type="date" value={f.dateTo} onChange={(e) => setF({ ...f, dateTo: e.target.value })} aria-label="To" />
          <select className={input} value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}>
            <option value="">All results</option><option value="success">Success</option><option value="failure">Failure</option>
          </select>
          <button type="button" className="rounded bg-[var(--navy)] px-3 py-2 text-white" onClick={() => load(1)}>Apply</button>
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
          <thead className="bg-[var(--line)]/30"><tr><th className="p-2">#</th><th className="p-2">Date and time</th><th className="p-2">Who</th><th className="p-2">Event</th><th className="p-2">Module</th><th className="p-2">Result</th></tr></thead>
          <tbody>
            {items.map((e) => (
              <FragmentRow key={e.id} e={e} api={api} open={open === e.id} toggle={() => setOpen(open === e.id ? null : e.id)} onCorrected={() => load(page)} />
            ))}
            {items.length === 0 ? <tr><td className="p-3 text-[var(--stone)]" colSpan={6}>No events.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <nav className="flex flex-wrap items-center gap-3 text-sm" aria-label="Audit trail pages">
        <button type="button" disabled={page <= 1} className="rounded border border-[var(--line)] px-3 py-2 disabled:opacity-40" onClick={() => load(1)}>First</button>
        <button type="button" disabled={page <= 1} className="rounded border border-[var(--line)] px-3 py-2 disabled:opacity-40" onClick={() => load(page - 1)}>Previous</button>
        <span>Page {page} of {pages} ({total} events)</span>
        <button type="button" disabled={page >= pages} className="rounded border border-[var(--line)] px-3 py-2 disabled:opacity-40" onClick={() => load(page + 1)}>Next</button>
        <button type="button" disabled={page >= pages} className="rounded border border-[var(--line)] px-3 py-2 disabled:opacity-40" onClick={() => load(pages)}>Last</button>
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const n = Number(jump); if (n >= 1) void load(Math.min(n, pages)); setJump(""); }}>
          <input className={input + " w-20"} inputMode="numeric" placeholder="Page" value={jump} onChange={(e) => setJump(e.target.value.replace(/\D/g, ""))} aria-label="Go to page" />
          <button className="rounded border border-[var(--line)] px-3 py-2">Go</button>
        </form>
        <label className="flex items-center gap-2">Per page
          <select className={input} value={pageSize} onChange={(e) => { const n = Number(e.target.value); setPageSize(n); void load(1, n); }}>
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </nav>
    </div>
  );
}

function CorrectionForm({ e, api, onDone }: { e: Ev; api: string; onDone: () => void }) {
  const [show, setShow] = useState(false);
  const [v, setV] = useState({ field: "", oldValue: "", correctedValue: "", reason: "" });
  const [msg, setMsg] = useState("");
  async function save() {
    setMsg("");
    const res = await fetch(`${api}/correction`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId: e.id, ...v }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg(j.error ?? "The correction could not be recorded.");
    setShow(false); onDone();
  }
  const input = "rounded border border-[var(--line)] p-2 text-sm";
  if (!show) return <button type="button" className="mt-2 underline" onClick={() => setShow(true)}>Record a correction</button>;
  return (
    <div className="mt-2 grid gap-2 sm:max-w-xl">
      <p className="text-[var(--stone)]">This event stays as it is. A new correction event is added that points to it.</p>
      <input className={input} placeholder="Field that was wrong" value={v.field} onChange={(x) => setV({ ...v, field: x.target.value })} />
      <input className={input} placeholder="Old value" value={v.oldValue} onChange={(x) => setV({ ...v, oldValue: x.target.value })} />
      <input className={input} placeholder="Corrected value" value={v.correctedValue} onChange={(x) => setV({ ...v, correctedValue: x.target.value })} />
      <input className={input} placeholder="Reason (at least 8 characters)" value={v.reason} onChange={(x) => setV({ ...v, reason: x.target.value })} />
      <div className="flex gap-3"><button type="button" className="rounded bg-[var(--navy)] px-3 py-2 text-white" onClick={save}>Record correction</button><button type="button" className="underline" onClick={() => setShow(false)}>Cancel</button></div>
      {msg ? <p className="text-red-700">{msg}</p> : null}
    </div>
  );
}

function FragmentRow({ e, api, open, toggle, onCorrected }: { e: Ev; api: string; open: boolean; toggle: () => void; onCorrected: () => void }) {
  return (
    <>
      <tr className="cursor-pointer border-t border-[var(--line)] hover:bg-[var(--line)]/20" onClick={toggle}>
        <td className="p-2">{e.sequence}</td>
        <td className="p-2 whitespace-nowrap">{new Date(e.occurredAt).toLocaleString()}</td>
        <td className="p-2">{e.actorName ?? "System"}{e.actorRole ? <span className="text-[var(--stone)]"> ({e.actorRole.replace(/_/g, " ")})</span> : null}</td>
        <td className="p-2">{e.eventType.replace(/_/g, " ").toLowerCase()}<span className="block text-xs text-[var(--stone)]">{e.action}</span></td>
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
          <CorrectionForm e={e} api={api} onDone={onCorrected} />
        </td></tr>
      ) : null}
    </>
  );
}
