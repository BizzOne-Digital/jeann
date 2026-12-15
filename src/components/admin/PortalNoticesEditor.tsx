"use client";

import { useState } from "react";

type Notice = {
  key: string;
  label: string;
  where: string;
  defaultText: string;
  stronger: string;
  current: string;
  edited: boolean;
};

function NoticeRow({ notice }: { notice: Notice }) {
  const [text, setText] = useState(notice.current);
  const [edited, setEdited] = useState(notice.edited);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save(next: string | null) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/portal-notices", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: notice.key, text: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save.");
      if (next === null) {
        setText(notice.defaultText);
        setEdited(false);
        setMessage("Restored to the built-in text.");
      } else {
        setEdited(true);
        setMessage("Saved. Buyers see it now.");
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-2 rounded-lg border border-[var(--line)] bg-white p-5">
      <div>
        <p className="font-semibold text-[var(--navy)]">
          {notice.label} {edited ? <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">Edited</span> : null}
        </p>
        <p className="text-xs text-[var(--stone)]">Shown: {notice.where}</p>
      </div>
      <textarea className="field min-h-32" value={text} maxLength={4000} onChange={(e) => { setText(e.target.value); setMessage(null); }} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary text-xs" disabled={busy || !text.trim()} onClick={() => save(text.trim())}>
          Save
        </button>
        <button type="button" className="btn text-xs" disabled={busy} onClick={() => { setText(notice.stronger); setMessage("The stronger ICC wording is in the box. Press Save to use it."); }}>
          Use the stronger ICC wording
        </button>
        <button type="button" className="btn text-xs" disabled={busy || !edited} onClick={() => save(null)}>
          Restore the built-in text
        </button>
        {message ? <span className="text-xs text-[var(--stone)]">{message}</span> : null}
      </div>
    </li>
  );
}

/** Edit the wording of the buyer portal's warnings. The stronger ICC wording is a draft for legal review. */
export function PortalNoticesEditor({ notices }: { notices: Notice[] }) {
  return (
    <div className="space-y-4">
      <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
        The stronger wording refers to the ICC rules (Incoterms&reg; 2020 and UCP 600). It is a draft: please have your legal counsel review any
        warning before you publish it.
      </p>
      <ul className="space-y-4">
        {notices.map((n) => (
          <NoticeRow key={n.key} notice={n} />
        ))}
      </ul>
    </div>
  );
}
