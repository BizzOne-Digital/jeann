"use client";

import { useEffect, useState } from "react";

type Row = { key: string; version: number; title: string; body: string; publishedAt: string | null };

const LABEL: Record<string, string> = { agent_portal_terms: "Agent terms and conditions", broker_portal_terms: "Broker terms and conditions" };

export function AdminIntermediaryTerms() {
  const [items, setItems] = useState<Row[]>([]);
  const [key, setKey] = useState("agent_portal_terms");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    const res = await fetch("/api/admin/intermediary-terms");
    if (res.ok) setItems((await res.json()).items);
  }
  useEffect(() => { void load(); }, []);

  async function publish() {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/admin/intermediary-terms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, title, body }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setMsg({ ok: true, text: `Published as version ${data.version}. Agents and brokers must now accept it before they can trade.` });
      setBody("");
      void load();
    } else setMsg({ ok: false, text: data.error ?? "Could not publish the terms." });
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((i) => (
          <div key={i.key} className="rounded border border-[var(--line)] p-4 text-sm">
            <p className="font-medium text-[var(--navy)]">{LABEL[i.key]}</p>
            <p className="text-[var(--stone)]">{i.version ? `Version ${i.version} published: ${i.title}` : "Not published yet. Nobody is asked to accept it until you publish."}</p>
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded border border-[var(--line)] p-4">
        <h2 className="font-medium text-[var(--navy)]">Publish new terms</h2>
        <select className="input" value={key} onChange={(e) => setKey(e.target.value)}>
          <option value="agent_portal_terms">Agent terms and conditions</option>
          <option value="broker_portal_terms">Broker terms and conditions</option>
        </select>
        <input className="input w-full" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="input min-h-64 w-full" placeholder="Paste the full terms text" value={body} onChange={(e) => setBody(e.target.value)} />
        <button type="button" className="btn btn-primary text-sm" disabled={busy || !title || !body} onClick={publish}>Publish</button>
        {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
      </div>
    </div>
  );
}
