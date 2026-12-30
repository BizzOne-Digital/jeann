"use client";

import { useEffect, useState } from "react";
import { BANK_FIELDS, type BankField } from "@/lib/company/bank-details";

const API = "/api/admin/company-bank";

export function AdminCompanyBank() {
  const [values, setValues] = useState<Record<BankField, string>>({ bankName: "", bankAddress: "", swift: "", account: "", officer: "", contact: "" });
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void fetch(API).then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      setValues(d.values);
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

  return (
    <div className="space-y-4 rounded-lg border border-[var(--line)] bg-white p-5">
      <p className="text-sm text-[var(--stone)]">
        Finekarts' bank details are entered once here. They fill the seller's bank parts of the SCO, FCO, PSA and Proforma on every buyer order, so they do not have to be typed each time.
        You can change them whenever the bank details change. A manager can still correct a single document by hand.
        {savedAt ? ` Last saved ${new Date(savedAt).toLocaleString()}.` : ""}
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {BANK_FIELDS.map((f) => (
          <label key={f.field} className="text-sm">
            {f.label}
            <input
              className="input w-full"
              value={values[f.field]}
              maxLength={f.field === "swift" ? 11 : undefined}
              onChange={(e) => setValues({ ...values, [f.field]: f.field === "swift" ? e.target.value.toUpperCase() : e.target.value })}
            />
          </label>
        ))}
      </div>
      <button type="button" className="btn btn-primary text-sm" disabled={busy} onClick={save}>Save bank details</button>
      {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
