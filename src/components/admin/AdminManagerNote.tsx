"use client";

import { useEffect, useState } from "react";

const API = "/api/admin/manager-notes";

export function AdminManagerNote() {
  const [body, setBody] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void fetch(API).then(async (res) => {
      if (!res.ok) return;
      const data = await res.json();
      setBody(data.body ?? "");
      setSaved(data.updatedAt ?? null);
    });
  }, []);

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await fetch(API, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body }) });
    setBusy(false);
    if (res.ok) {
      setSaved(new Date().toISOString());
      setMsg({ ok: true, text: "Saved." });
    } else setMsg({ ok: false, text: "Could not save the note." });
  }

  return (
    <div className="space-y-3 rounded border border-[var(--line)] p-4">
      <h2 className="font-medium text-[var(--navy)]">Agent guidance (managers only)</h2>
      <p className="text-xs text-[var(--stone)]">
        Private. Only managers can see or edit this. It is not part of the terms and no agent, broker, buyer, supplier or other staff member can see it.
        {saved ? ` Last saved ${new Date(saved).toLocaleString()}.` : ""}
      </p>
      <textarea className="input min-h-64 w-full" placeholder="Write the guidance here" value={body} onChange={(e) => setBody(e.target.value)} />
      <button type="button" className="btn btn-primary text-sm" disabled={busy} onClick={save}>Save</button>
      {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
