"use client";

import { useCallback, useEffect, useState } from "react";

type Delivery = { sequence: number; plannedMt: number; dischargedMt: number | null; status: string; amount: number | null; paymentReference: string };
type Schedule = { id: string; reference: string; contractReference: string; commodity: string; totalMt: number; ratePerMt: number; currency: string; status: string; organizationName: string; kind: string; deliveries: Delivery[] };
type Org = { id: string; name: string; type: string; agentNumber: string };
type Data = { rules: { base: number; cap: number }; organizations: Org[]; schedules: Schedule[] };

const API = "/api/admin/commission";

export function AdminCommission() {
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState({ base: "", cap: "" });
  const [f, setF] = useState({ organizationId: "", contractReference: "", commodity: "", totalMt: "", ratePerMt: "", currency: "USD", deliveries: "1", transactionId: "", notes: "" });

  const load = useCallback(async () => {
    const res = await fetch(API, { credentials: "same-origin" });
    if (res.ok) {
      const d = await res.json();
      setData(d);
      setRules({ base: String(d.rules.base), cap: String(d.rules.cap) });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(url: string, body: unknown, okText: string) {
    setBusy(true);
    setMsg(null);
    const res = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) { setMsg({ ok: true, text: okText }); void load(); return true; }
    setMsg({ ok: false, text: j.error ?? "Could not save." });
    return false;
  }

  async function create() {
    const total = Number(f.totalMt);
    const n = Math.max(1, Math.floor(Number(f.deliveries) || 1));
    const each = Math.round((total / n) * 1000) / 1000;
    const ok = await post(API, {
      organizationId: f.organizationId, transactionId: f.transactionId.trim(), contractReference: f.contractReference, commodity: f.commodity,
      totalMt: total, ratePerMt: Number(f.ratePerMt), currency: f.currency, notes: f.notes,
      deliveries: Array.from({ length: n }, () => ({ plannedMt: each })),
    }, "Commission schedule issued.");
    if (ok) setF({ ...f, contractReference: "", commodity: "", totalMt: "", ratePerMt: "", deliveries: "1", transactionId: "", notes: "" });
  }

  async function saveRules() {
    if (!window.confirm("Change the base rate and the cap? Schedules already issued keep their rate.")) return;
    await post(`${API}/rules`, { base: Number(rules.base), cap: Number(rules.cap) }, "Base rate and cap saved.");
  }

  function earned(s: Schedule, d: Delivery) {
    const v = window.prompt(`Net metric tons discharged for delivery ${d.sequence}`, String(d.plannedMt));
    if (v && Number(v) > 0) void post(`${API}/${s.id}`, { action: "earned", sequence: d.sequence, dischargedMt: Number(v) }, "Delivery marked as earned.");
  }
  function paid(s: Schedule, d: Delivery) {
    const v = window.prompt("TT payment reference (bank transfer reference)");
    if (v && v.trim().length >= 3) void post(`${API}/${s.id}`, { action: "paid", sequence: d.sequence, paymentReference: v.trim() }, "Delivery marked as paid.");
  }
  function cancel(s: Schedule) {
    const v = window.prompt("Reason for cancelling this schedule");
    if (v && v.trim().length >= 3) void post(`${API}/${s.id}`, { action: "cancel", reason: v.trim() }, "Schedule cancelled.");
  }

  if (!data) return <p className="text-sm text-[var(--stone)]">Loading…</p>;
  return (
    <div className="space-y-6">
      <div className="space-y-2 rounded border border-[var(--line)] p-4 text-sm">
        <h2 className="font-medium text-[var(--navy)]">Base rate and cap (per metric ton)</h2>
        <div className="flex flex-wrap items-center gap-2">
          <label>Base rate <input className="input w-24" inputMode="decimal" value={rules.base} onChange={(e) => setRules({ ...rules, base: e.target.value })} /></label>
          <label>Cap <input className="input w-24" inputMode="decimal" value={rules.cap} onChange={(e) => setRules({ ...rules, cap: e.target.value })} /></label>
          <button type="button" className="btn text-sm" disabled={busy || !rules.base || !rules.cap} onClick={saveRules}>Save</button>
        </div>
        <p className="text-[var(--stone)]">The same cap applies to all agents and brokers. A new cap applies to schedules issued from now on.</p>
      </div>
      <div className="space-y-3 rounded border border-[var(--line)] p-4 text-sm">
        <h2 className="font-medium text-[var(--navy)]">Issue a commission schedule</h2>
        <p className="text-[var(--stone)]">Base rate {data.rules.base.toFixed(2)} per metric ton, cap {data.rules.cap.toFixed(2)} per metric ton. Currency follows the contract: USD outside Canada, CAD within Canada.</p>
        <div className="grid gap-3 md:grid-cols-2">
          <select className="input" value={f.organizationId} onChange={(e) => setF({ ...f, organizationId: e.target.value })}>
            <option value="">Choose an agent or broker</option>
            {data.organizations.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.type}{o.agentNumber ? ", " + o.agentNumber : ""})</option>)}
          </select>
          <input className="input" placeholder="Contract / PSA number" value={f.contractReference} onChange={(e) => setF({ ...f, contractReference: e.target.value })} />
          <input className="input" placeholder="Commodity (e.g. ICUMSA 45 sugar)" value={f.commodity} onChange={(e) => setF({ ...f, commodity: e.target.value })} />
          <input className="input" placeholder="Total contract quantity (MT)" inputMode="decimal" value={f.totalMt} onChange={(e) => setF({ ...f, totalMt: e.target.value })} />
          <input className="input" placeholder={`Rate per MT (max ${data.rules.cap.toFixed(2)})`} inputMode="decimal" value={f.ratePerMt} onChange={(e) => setF({ ...f, ratePerMt: e.target.value })} />
          <select className="input" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>
            <option value="USD">USD (outside Canada)</option>
            <option value="CAD">CAD (within Canada)</option>
          </select>
          <input className="input" placeholder="Number of deliveries" inputMode="numeric" value={f.deliveries} onChange={(e) => setF({ ...f, deliveries: e.target.value })} />
          <input className="input" placeholder="Order ID (optional)" value={f.transactionId} onChange={(e) => setF({ ...f, transactionId: e.target.value })} />
        </div>
        <textarea className="input w-full" placeholder="Notes (optional)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        <button type="button" className="btn btn-primary text-sm" disabled={busy || !f.organizationId || !f.commodity || !f.totalMt || !f.ratePerMt} onClick={create}>Issue schedule</button>
        {msg && <p className={msg.ok ? "text-green-700" : "text-red-700"}>{msg.text}</p>}
      </div>

      {data.schedules.map((s) => (
        <section key={s.id} className="rounded border border-[var(--line)] p-4 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <p className="font-medium text-[var(--navy)]">{s.reference} · {s.organizationName} ({s.kind}){s.contractReference ? ` · ${s.contractReference}` : ""}</p>
            <p className="text-[var(--stone)]">{s.status === "cancelled" ? "Cancelled" : "Active"}</p>
          </div>
          <p className="mt-1 text-[var(--stone)]">{s.commodity} · {s.totalMt.toLocaleString()} MT · {s.ratePerMt.toFixed(2)} {s.currency} per MT</p>
          <table className="mt-2 w-full text-left">
            <thead className="text-[var(--stone)]"><tr><th>Delivery</th><th>Planned MT</th><th>Discharged MT</th><th>Commission</th><th>Status</th><th /></tr></thead>
            <tbody>
              {s.deliveries.map((d) => (
                <tr key={d.sequence} className="border-t border-[var(--line)]">
                  <td className="py-1">{d.sequence}</td>
                  <td>{d.plannedMt.toLocaleString()}</td>
                  <td>{d.dischargedMt != null ? d.dischargedMt.toLocaleString() : "-"}</td>
                  <td>{d.amount != null ? `${d.amount.toFixed(2)} ${s.currency}` : "-"}</td>
                  <td>{d.status}{d.paymentReference ? ` (${d.paymentReference})` : ""}</td>
                  <td className="space-x-2">
                    {s.status === "active" && d.status === "scheduled" && <button type="button" className="underline" disabled={busy} onClick={() => earned(s, d)}>Mark earned</button>}
                    {s.status === "active" && d.status === "earned" && <button type="button" className="underline" disabled={busy} onClick={() => paid(s, d)}>Mark paid</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {s.status === "active" && <button type="button" className="mt-2 underline" disabled={busy} onClick={() => cancel(s)}>Cancel schedule</button>}
        </section>
      ))}
    </div>
  );
}
