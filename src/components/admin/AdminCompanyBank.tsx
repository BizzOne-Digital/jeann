"use client";

import { useEffect, useState } from "react";
import { BANK_FIELDS } from "@/lib/company/bank-details";
import { COMPANY_FIELDS } from "@/lib/company/company-details";

const API = "/api/admin/company-bank";
const ALL = [...COMPANY_FIELDS.map((f) => f.field), ...BANK_FIELDS.map((f) => f.field)] as string[];
const LONG = new Set(["address", "courierAddress", "bankAddress"]);

export function AdminCompanyBank() {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(ALL.map((f) => [f, ""])));
  const [standard, setStandard] = useState<Record<string, string>>({});
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void fetch(API).then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      setValues({ ...Object.fromEntries(ALL.map((f) => [f, ""])), ...d.values });
      setStandard(d.standard ?? {});
      setSavedAt(d.updatedAt);
    });
  }, []);

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await fetch(API, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setSavedAt(new Date().toISOString());
      setMsg({ ok: true, text: "Saved. New documents use these details. Documents already generated are not changed." });
    } else setMsg({ ok: false, text: j.error ?? "Could not save." });
  }

  const box = (field: string, label: string, hint?: string) => (
    <label key={field} className={`text-sm ${LONG.has(field) ? "md:col-span-2" : ""}`}>
      {label}
      <input
        className="input w-full"
        value={values[field] ?? ""}
        placeholder={hint}
        maxLength={field === "swift" ? 11 : undefined}
        onChange={(e) => setValues({ ...values, [field]: field === "swift" ? e.target.value.toUpperCase() : e.target.value })}
      />
    </label>
  );

  return (
    <div className="space-y-6 rounded-lg border border-[var(--line)] bg-white p-5">
      <p className="text-sm text-[var(--stone)]">
        Finekarts' own details are entered here once and fill the SCO, FCO, PSA, Proforma and the other order documents, so they do not have to be typed each time.
        Change them whenever they change; new documents use the new details and documents already generated stay as they are. A single document can still be corrected by hand.
        {savedAt ? ` Last saved ${new Date(savedAt).toLocaleString()}.` : ""}
      </p>
      <section className="space-y-3">
        <h2 className="font-semibold text-[var(--navy)]">Company</h2>
        <p className="text-xs text-[var(--stone)]">Where a box is left empty the standard detail shown in grey is used.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {COMPANY_FIELDS.map((f) => box(f.field, f.label, standard[f.field] || undefined))}
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold text-[var(--navy)]">Bank</h2>
        <p className="text-xs text-[var(--stone)]">Used as the seller's bank on buyer orders, where Finekarts is the seller.</p>
        <div className="grid gap-3 md:grid-cols-2">{BANK_FIELDS.map((f) => box(f.field, f.label))}</div>
      </section>
      <button type="button" className="btn btn-primary text-sm" disabled={busy} onClick={save}>Save details</button>
      {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
