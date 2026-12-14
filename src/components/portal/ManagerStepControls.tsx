"use client";

import { useState } from "react";

type Step = { key: string; order: number; title: string; status: string; skipReason?: string; forcedOpen?: boolean; override?: { action: string; reason: string; at: string } | null };

const DONE = ["completed", "approved", "skipped"];

/** Manager control: open a step out of order, skip it, or reopen a finished one. Always with a written reason, always audited. */
export function ManagerStepControls({ transactionId, steps, onChanged }: { transactionId: string; steps: Step[]; onChanged: () => void }) {
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  async function run(stepKey: string, action: "open" | "skip" | "reopen") {
    setBusy(stepKey + action); setError(""); setNote("");
    const res = await fetch(`/api/transactions/${transactionId}/steps/${stepKey}/override`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reason: reason[stepKey] ?? "" }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) return setError(j.error ?? "The change could not be made.");
    setNote(`Done: ${action} recorded for this step.`);
    setReason((r) => ({ ...r, [stepKey]: "" }));
    onChanged();
  }

  const sorted = [...steps].sort((a, b) => a.order - b.order);
  return (
    <section className="mt-6 rounded-lg border border-[var(--line)] bg-white p-4 text-sm">
      <h3 className="font-semibold text-[var(--navy)]">Manager controls</h3>
      <p className="mt-1 text-[var(--stone)]">Every transaction is different. A manager can open a step before the earlier ones are done, skip a step, or reopen a finished one. A written reason is required and every change is recorded in the audit trail.</p>
      <ul className="mt-3 divide-y divide-[var(--line)]">
        {sorted.map((s) => {
          const done = DONE.includes(s.status);
          return (
            <li key={s.key} className="grid gap-2 py-3">
              <p><b>{s.order}.</b> {s.title} <span className="text-[var(--stone)]">({s.status.replace(/_/g, " ")}{s.forcedOpen ? ", opened by a manager" : ""})</span></p>
              {s.override ? <p className="text-xs text-[var(--stone)]">Last manager change: {s.override.action} on {new Date(s.override.at).toLocaleString()}. Reason: {s.override.reason}</p> : null}
              <div className="flex flex-wrap items-center gap-2">
                <input className="min-w-[16rem] flex-1 rounded border border-[var(--line)] p-2" placeholder="Reason (at least 8 characters)" value={reason[s.key] ?? ""} onChange={(e) => setReason((r) => ({ ...r, [s.key]: e.target.value }))} />
                {!done ? <button type="button" disabled={!!busy} className="rounded border border-[var(--line)] px-3 py-2" onClick={() => run(s.key, "open")}>Open now</button> : null}
                {!done ? <button type="button" disabled={!!busy} className="rounded border border-[var(--line)] px-3 py-2" onClick={() => run(s.key, "skip")}>Skip</button> : null}
                {done ? <button type="button" disabled={!!busy} className="rounded border border-[var(--line)] px-3 py-2" onClick={() => run(s.key, "reopen")}>Reopen</button> : null}
              </div>
            </li>
          );
        })}
      </ul>
      {error ? <p className="mt-2 text-red-700">{error}</p> : null}
      {note ? <p className="mt-2 text-green-700">{note}</p> : null}
    </section>
  );
}
