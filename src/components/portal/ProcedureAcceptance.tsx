"use client";

import { useEffect, useState } from "react";

/**
 * The ICPO is irrevocable. Before the buyer issues one, the buyer accepts the steps and deadlines of the SCO or FCO.
 * Shown only until it has been accepted, and not at all once an ICPO is already on the order.
 */
export function ProcedureAcceptance({ transactionId, hasIcpo, onAccepted }: { transactionId: string; hasIcpo: boolean; onAccepted?: () => void }) {
  const [accepted, setAccepted] = useState<boolean | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/portal/buyer/transactions/${transactionId}`, { credentials: "same-origin" })
      .then((r) => r.json())
      .then((j) => { if (!cancelled) setAccepted(Boolean(j.transaction?.procedureAcceptedAt)); })
      .catch(() => { if (!cancelled) setAccepted(null); });
    return () => { cancelled = true; };
  }, [transactionId]);

  if (hasIcpo || accepted !== false) return null;

  async function accept() {
    setBusy(true); setError("");
    const res = await fetch(`/api/portal/buyer/transactions/${transactionId}/accept-procedure`, { method: "POST", credentials: "same-origin" });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(j.error ?? "Could not record your acceptance.");
    setAccepted(true);
    onAccepted?.();
  }

  return (
    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
      <p className="font-semibold text-[var(--navy)]">Before you issue the ICPO</p>
      <p className="mt-1">
        The ICPO is irrevocable. Once it is issued, the transaction goes forward to the end. Please issue it only if you are
        willing to complete every step as set out in the SCO or FCO, within the deadlines it states.
      </p>
      <label className="mt-3 flex items-start gap-2">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1" />
        <span>I accept the steps and the deadlines of the SCO or FCO.</span>
      </label>
      <button type="button" disabled={!agree || busy} onClick={accept} className="mt-3 rounded bg-[var(--navy)] px-4 py-2 text-white disabled:opacity-50">
        {busy ? "Saving..." : "Accept and continue"}
      </button>
      {error ? <p className="mt-2 text-red-700">{error}</p> : null}
    </div>
  );
}
