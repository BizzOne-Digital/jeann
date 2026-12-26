"use client";

import { useCallback, useEffect, useState } from "react";

type Slim = { version: number; title: string; body: string; at: string | null };
type Row = { key: string; published: Slim | null; draft: Slim | null };

const LABEL: Record<string, string> = { agent_portal_terms: "Agent terms and conditions", broker_portal_terms: "Broker terms and conditions", buyer_portal_terms: "Buyer terms and conditions" };
const API = "/api/admin/intermediary-terms";

export function AdminIntermediaryTerms() {
  const [items, setItems] = useState<Row[]>([]);
  const [key, setKey] = useState("agent_portal_terms");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const current = items.find((i) => i.key === key);

  /** Opens the editor on the draft if there is one, otherwise on the published text, so it can be edited later. */
  const open = useCallback((row: Row | undefined) => {
    const src = row?.draft ?? row?.published;
    setTitle(src?.title ?? "");
    setBody(src?.body ?? "");
  }, []);

  const load = useCallback(async (reopenKey?: string) => {
    const res = await fetch(API);
    if (!res.ok) return;
    const list: Row[] = (await res.json()).items;
    setItems(list);
    if (reopenKey) open(list.find((i) => i.key === reopenKey));
  }, [open]);

  useEffect(() => { void load(key); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function chooseKey(next: string) {
    setKey(next);
    setMsg(null);
    open(items.find((i) => i.key === next));
  }

  async function send(action: "save_draft" | "publish") {
    if (action === "publish" && !window.confirm("Publish this text? Every account of this type will have to accept this new version before it can trade.")) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, action, title, body }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setMsg({ ok: true, text: action === "publish" ? `Published as version ${data.version}. Accounts of this type must now accept it before they can trade.` : "Draft saved. Nobody is asked to accept it until you publish." });
      void load(key);
    } else setMsg({ ok: false, text: data.error ?? "Could not save the terms." });
  }

  async function discard() {
    if (!window.confirm("Discard the draft? The published terms are not changed.")) return;
    setBusy(true);
    const res = await fetch(API, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
    setBusy(false);
    if (res.ok) {
      setMsg({ ok: true, text: "Draft discarded." });
      void load(key);
    } else setMsg({ ok: false, text: "Could not discard the draft." });
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((i) => (
          <div key={i.key} className="rounded border border-[var(--line)] p-4 text-sm">
            <p className="font-medium text-[var(--navy)]">{LABEL[i.key]}</p>
            <p className="text-[var(--stone)]">
              {i.published ? `Version ${i.published.version} is published: ${i.published.title}` : "Not published yet. Nobody is asked to accept it until you publish."}
            </p>
            {i.draft && <p className="text-amber-700">A draft is saved and not published.</p>}
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded border border-[var(--line)] p-4">
        <h2 className="font-medium text-[var(--navy)]">Edit terms</h2>
        <select className="input" value={key} onChange={(e) => chooseKey(e.target.value)}>
          <option value="agent_portal_terms">Agent terms and conditions</option>
          <option value="broker_portal_terms">Broker terms and conditions</option>
          <option value="buyer_portal_terms">Buyer terms and conditions</option>
        </select>
        <p className="text-xs text-[var(--stone)]">
          {current?.draft ? "Editing your saved draft." : current?.published ? "Editing the published text. Saving keeps it as a draft; the published version stays as it is until you publish." : "Paste the full terms text."}
        </p>
        <input className="input w-full" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="input min-h-96 w-full" placeholder="Paste the full terms text" value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn text-sm" disabled={busy || !title || !body} onClick={() => send("save_draft")}>Save draft</button>
          <button type="button" className="btn btn-primary text-sm" disabled={busy || !title || !body} onClick={() => send("publish")}>Publish</button>
          {current?.draft && <button type="button" className="btn text-sm" disabled={busy} onClick={discard}>Discard draft</button>}
        </div>
        {msg && <p className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
      </div>
    </div>
  );
}
