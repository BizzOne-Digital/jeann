"use client";

import { useCallback, useEffect, useState } from "react";

type Row = { key: string; name: string; kind: string; headquarters: string; note?: string; custom: boolean; status: string; accountOwner: string; notes: string };

const STATUS: Record<string, string> = {
  not_connected: "Not connected",
  test: "Test (simulated)",
  sandbox: "Sandbox (not built yet)",
  live: "Live (not built yet)",
  disabled: "Switched off",
};

export function CarrierManager() {
  const [rows, setRows] = useState<Row[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [name, setName] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/carriers", { credentials: "same-origin" });
    const json = (await res.json()) as { carriers?: Row[]; error?: string };
    if (!res.ok) setMessage(json.error ?? "Could not load the companies.");
    else setRows(json.carriers ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(key: string, change: Partial<Pick<Row, "status" | "accountOwner" | "notes">>) {
    setMessage(null);
    const res = await fetch("/api/admin/carriers", { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, ...change }) });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) setMessage(json.error ?? "Could not save.");
    await load();
  }

  async function add() {
    setMessage(null);
    const res = await fetch("/api/admin/carriers", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) setMessage(json.error ?? "Could not add the company.");
    else setName("");
    await load();
  }

  return (
    <div className="space-y-5">
      <p className="rounded-lg border border-[var(--line)] bg-white p-4 text-sm text-[var(--stone)]">
        Today only the simulated carrier works: choose Test to try booking, rates, schedules and tracking without contacting any company. A real connection is added company by company once its API access is granted. Keys and passwords go only into the server's secure settings.
      </p>
      {message ? <p className="text-sm text-red-700">{message}</p> : null}
      <ul className="divide-y divide-[var(--line)] rounded-lg border border-[var(--line)] bg-white">
        {rows.map((r) => (
          <li key={r.key} className="space-y-2 p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium text-[var(--navy)]">{r.name}</p>
                <p className="text-xs text-[var(--stone)]">{[r.headquarters, r.note].filter(Boolean).join(" · ")}</p>
              </div>
              <span className="rounded-full bg-stone-100 px-3 py-1 text-xs text-stone-700">{STATUS[r.status] ?? r.status}</span>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="text-xs text-[var(--stone)]">
                Status
                <select className="input mt-1 block" value={r.status} onChange={(e) => void save(r.key, { status: e.target.value })}>
                  <option value="not_connected">Not connected</option>
                  <option value="test">Test (simulated)</option>
                  <option value="disabled">Switched off</option>
                </select>
              </label>
              <label className="text-xs text-[var(--stone)]">
                Bookings made under
                <select className="input mt-1 block" value={r.accountOwner} onChange={(e) => void save(r.key, { accountOwner: e.target.value })}>
                  <option value="finekarts">Finekarts' carrier account</option>
                  <option value="shipper">The shipper's own account</option>
                </select>
              </label>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-[var(--line)] bg-white p-4">
        <label className="text-xs text-[var(--stone)]">
          Add another company
          <input className="input mt-1 block" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>
        <button type="button" className="btn btn-secondary text-sm" disabled={name.trim().length < 2} onClick={() => void add()}>
          Add
        </button>
      </div>
    </div>
  );
}
