"use client";

import { useEffect, useState } from "react";

type Delivery = { sequence: number; plannedMt: number; plannedDate: string | null; dischargedMt: number | null; status: string; amount: number | null; paidAt: string | null; paymentReference: string };
type Schedule = { id: string; reference: string; contractReference: string; commodity: string; totalMt: number; ratePerMt: number; currency: string; status: string; deliveries: Delivery[] };

const LABEL: Record<string, string> = { scheduled: "Scheduled", earned: "Earned, payment due by TT", paid: "Paid", cancelled: "Cancelled" };

/** An agent's or broker's own commission schedules: rate, deliveries and payments. */
export function IntermediaryCommission({ kind }: { kind: "agent" | "broker" }) {
  const [items, setItems] = useState<Schedule[] | null>(null);
  useEffect(() => {
    fetch(`/api/portal/${kind}/commission`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j) => setItems(j.items));
  }, [kind]);

  if (!items) return <p className="text-sm text-[var(--stone)]">Loading…</p>;
  if (!items.length) return <p className="text-sm text-[var(--stone)]">No commission schedule has been issued to you yet. Finekarts issues one for each contract.</p>;
  return (
    <div className="space-y-6">
      {items.map((s) => (
        <section key={s.id} className="rounded border border-[var(--line)] p-4 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <p className="font-medium text-[var(--navy)]">{s.reference}{s.contractReference ? ` · ${s.contractReference}` : ""}</p>
            <p className="text-[var(--stone)]">{s.status === "cancelled" ? "Cancelled" : "Active"}</p>
          </div>
          <p className="mt-1 text-[var(--stone)]">{s.commodity} · {s.totalMt.toLocaleString()} MT · {s.ratePerMt.toFixed(2)} {s.currency} per MT</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left">
              <thead className="text-[var(--stone)]"><tr><th className="pr-4">Delivery</th><th className="pr-4">Planned MT</th><th className="pr-4">Discharged MT</th><th className="pr-4">Commission</th><th>Status</th></tr></thead>
              <tbody>
                {s.deliveries.map((d) => (
                  <tr key={d.sequence} className="border-t border-[var(--line)]">
                    <td className="py-1 pr-4">{d.sequence}</td>
                    <td className="pr-4">{d.plannedMt.toLocaleString()}</td>
                    <td className="pr-4">{d.dischargedMt != null ? d.dischargedMt.toLocaleString() : "-"}</td>
                    <td className="pr-4">{d.amount != null ? `${d.amount.toFixed(2)} ${s.currency}` : "-"}</td>
                    <td>{LABEL[d.status] ?? d.status}{d.status === "paid" && d.paymentReference ? ` (ref. ${d.paymentReference})` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
