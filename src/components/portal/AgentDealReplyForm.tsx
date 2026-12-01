"use client";

import { FormEvent, useState } from "react";

/** The agent or broker answers the question Finekarts asked on a submission. */
export function AgentDealReplyForm({ kind, dealId }: { kind: "agent" | "broker"; dealId: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/portal/${kind}/deals/${dealId}/reply`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not send your reply.");
      setSent(true);
      window.setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) return <p className="mt-2 text-xs text-green-700">Your reply was sent to Finekarts.</p>;
  return (
    <form onSubmit={onSubmit} className="mt-2 space-y-2">
      <textarea
        className="field min-h-20 w-full text-sm"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Your reply to Finekarts"
        maxLength={4000}
        required
      />
      <button type="submit" className="btn btn-primary text-xs" disabled={busy}>
        {busy ? "Sending…" : "Send reply"}
      </button>
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
    </form>
  );
}
