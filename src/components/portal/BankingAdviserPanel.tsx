"use client";

import { useCallback, useEffect, useState } from "react";

type Adviser = { userId: string; email: string; name: string };
type Data = { advisers: Adviser[]; assigned: { userId: string; email: string }[]; instrumentReady: boolean };

const API = "/api/admin/banking/advisers";

/** Finekarts managers: give a banking adviser access to the released documents of this order, or take it away. */
export function BankingAdviserPanel({ transactionId }: { transactionId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`${API}?transactionId=${transactionId}`, { credentials: "same-origin" });
    if (res.ok) setData(await res.json());
  }, [transactionId]);
  useEffect(() => { void load(); }, [load]);

  async function assign() {
    setBusy(true);
    setMsg(null);
    const res = await fetch(API, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId, adviserEmail: email }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) { setMsg({ ok: true, text: "The adviser can now open the released documents of this order." }); setEmail(""); void load(); }
    else setMsg({ ok: false, text: j.error ?? "Could not assign the adviser." });
  }

  async function remove(userId: string) {
    if (!window.confirm("Remove this adviser's access to this order?")) return;
    setBusy(true);
    const res = await fetch(API, { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId, adviserUserId: userId }) });
    setBusy(false);
    if (res.ok) { setMsg({ ok: true, text: "Access removed." }); void load(); }
    else setMsg({ ok: false, text: "Could not remove the access." });
  }

  if (!data) return null;
  return (
    <div className="mb-3 rounded border border-[var(--line)] bg-white px-4 py-3 text-sm">
      <p className="font-medium text-[var(--navy)]">Banking adviser access (managers only)</p>
      {!data.instrumentReady ? (
        <p className="mt-1 text-[var(--stone)]">This order has no banking instrument yet. Select the instrument in the Banking step first; then an adviser can be assigned here.</p>
      ) : (
        <>
          <p className="mt-1 text-[var(--stone)]">
            {data.assigned.length ? `Assigned: ${data.assigned.map((a) => a.email).join(", ")}` : "No adviser is assigned to this order."}
          </p>
          <ul className="mt-1 space-y-1">
            {data.assigned.map((a) => (
              <li key={a.userId}>
                {a.email} <button type="button" className="ml-2 underline" disabled={busy} onClick={() => remove(a.userId)}>Remove</button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select className="input" value={email} onChange={(e) => setEmail(e.target.value)}>
              <option value="">Choose a banking adviser</option>
              {data.advisers.filter((a) => !data.assigned.some((x) => x.userId === a.userId)).map((a) => (
                <option key={a.userId} value={a.email}>{a.name ? `${a.name} (${a.email})` : a.email}</option>
              ))}
            </select>
            <button type="button" className="btn btn-primary text-sm" disabled={busy || !email} onClick={assign}>Give access</button>
          </div>
        </>
      )}
      {msg && <p className={`mt-1 ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
