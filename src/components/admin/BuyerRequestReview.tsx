"use client";

import Link from "next/link";
import { useState } from "react";

type Props = {
  requestId: string;
  status: string;
  /** The last message from staff to the buyer, so the conversation is visible when the page is opened again. */
  lastMessage?: string;
  convertedTransactionId?: string;
};

/**
 * Staff receive what the buyer submitted and answer it, back and forth until the process is completed:
 * ask for more information (the buyer sees the message and can reply by editing and submitting again),
 * qualify, decline, mark as spam, and finally convert into a transaction.
 */
export function BuyerRequestReview({ requestId, status, lastMessage, convertedTransactionId }: Props) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [current, setCurrent] = useState(status);
  const [txId, setTxId] = useState(convertedTransactionId ?? "");
  const [txNumber, setTxNumber] = useState("");

  const submitted = ["submitted", "under_review", "new"].includes(current);
  const canAsk = ["submitted", "under_review", "new", "qualified", "more_information_required"].includes(current);
  const canQualify = ["submitted", "under_review", "new", "more_information_required"].includes(current);
  const canConvert = current === "qualified";

  async function act(action: "qualify" | "decline" | "more_info" | "spam" | "convert") {
    setError(null);
    setDone(null);
    if ((action === "more_info" || action === "decline") && !message.trim()) {
      setError(action === "more_info" ? "Write the message for the buyer first." : "Write the reason first.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/buyer-requests/${requestId}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          comment: action === "decline" ? undefined : message.trim() || undefined,
          reason: action === "decline" ? message.trim() : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        transactionId?: string;
        transactionNumber?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "That did not work.");
      if (data.status) setCurrent(data.status);
      if (data.transactionId) {
        setTxId(data.transactionId);
        setTxNumber(data.transactionNumber ?? "");
      }
      setMessage("");
      setDone(
        action === "more_info"
          ? "Your message is sent. The buyer sees it in the portal and can reply by editing the request and submitting it again."
          : action === "qualify"
            ? "Accepted. Now press Convert into a transaction to open the workflow."
            : action === "convert"
              ? "The transaction is open."
              : action === "decline"
                ? "Rejected. The buyer sees the reason."
                : "Marked as spam.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-lg border border-[var(--line)] bg-white p-5">
      <div>
        <h2 className="font-semibold text-[var(--navy)]">Reply to the buyer</h2>
        <p className="mt-1 text-xs text-[var(--stone)]">
          Current status: <strong className="capitalize">{current.replace(/_/g, " ")}</strong>. The buyer submits, you reply, and it goes back and forth
          until the request is ready to become a transaction.
        </p>
      </div>

      {lastMessage ? (
        <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="text-xs font-medium">Your last message to the buyer</p>
          <p className="mt-1 whitespace-pre-line">{lastMessage}</p>
        </div>
      ) : null}

      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {done ? <p className="text-sm text-green-700">{done}</p> : null}

      {txId ? (
        <p className="text-sm">
          Transaction {txNumber ? <strong>{txNumber}</strong> : null}{" "}
          <Link className="underline" href={`/workspace/transactions/${txId}`}>
            open it and continue the workflow
          </Link>
        </p>
      ) : null}

      {current === "converted" || current === "declined" || current === "spam" ? (
        <p className="rounded border border-[var(--line)] bg-[var(--cream,#faf8f3)] p-3 text-sm">
          {current === "converted"
            ? "This request was already accepted and turned into a transaction, so Accept and Reject are no longer shown. Accept and Reject appear on requests that are still waiting for your reply."
            : current === "declined"
              ? "This request was rejected, so it can no longer be accepted."
              : "This request was marked as spam."}{" "}
          <Link className="underline" href="/admin/buyer-requests">
            Open the list of requests waiting for you
          </Link>
        </p>
      ) : (
        <>
          {canAsk || canQualify ? (
            <textarea
              className="field min-h-24"
              placeholder="Message to the buyer (what is missing or what to change), or the reason if you decline"
              value={message}
              maxLength={1000}
              onChange={(e) => setMessage(e.target.value)}
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            {canAsk ? (
              <button type="button" className="btn btn-secondary text-sm" disabled={busy} onClick={() => act("more_info")}>
                Send the message and ask for more information
              </button>
            ) : null}
            {canQualify ? (
              <button type="button" className="btn btn-primary text-sm" disabled={busy || current === "more_information_required"} onClick={() => act("qualify")}>
                Accept (qualify)
              </button>
            ) : null}
            {canConvert ? (
              <button type="button" className="btn btn-primary text-sm" disabled={busy} onClick={() => act("convert")}>
                Convert into a transaction
              </button>
            ) : null}
            {submitted || canConvert ? (
              <button type="button" className="btn text-sm" disabled={busy} onClick={() => act("decline")}>
                Reject (decline)
              </button>
            ) : null}
            {submitted ? (
              <button type="button" className="btn text-sm" disabled={busy} onClick={() => act("spam")}>
                Spam
              </button>
            ) : null}
          </div>
          {current === "more_information_required" ? (
            <p className="text-xs text-[var(--stone)]">Waiting for the buyer to reply. You can qualify it once the buyer has submitted it again.</p>
          ) : null}
        </>
      )}
    </section>
  );
}
