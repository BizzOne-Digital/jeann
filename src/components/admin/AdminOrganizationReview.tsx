"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const STATUS_TEXT: Record<string, string> = {
  none: "The applicant has not saved a company profile yet.",
  draft: "The applicant is still filling in the company profile.",
  submitted: "Submitted. Waiting for your review.",
  resubmitted: "Resubmitted after your changes. Waiting for your review.",
  under_review: "Under review.",
  changes_requested: "You asked for changes. Waiting for the applicant.",
  approved: "Approved.",
  rejected: "Rejected.",
};

/** Start review, ask for changes, approve or reject a company profile. Every decision needs the words the applicant will read. */
export function AdminOrganizationReview({
  organizationId,
  cisProfileId,
  cisStatus,
  lastComment,
}: {
  organizationId: string;
  cisProfileId: string | null;
  cisStatus: string;
  lastComment: string;
}) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [override, setOverride] = useState<{ needed: boolean; reason: string }>({ needed: false, reason: "" });

  const reviewable = ["submitted", "resubmitted", "under_review"].includes(cisStatus);

  async function act(action: "start_review" | "request_changes" | "approve" | "reject") {
    if (!cisProfileId) return;
    setBusy(true);
    setError(null);
    setDone(null);
    const text = comment.trim();
    const res = await fetch(`/api/admin/organizations/${encodeURIComponent(organizationId)}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        cisProfileId,
        comment: action === "reject" ? undefined : text || undefined,
        reason: action === "reject" ? text || undefined : undefined,
        kybOverrideReason: override.reason.trim() || undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; canOverride?: boolean };
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Could not save the decision.");
      if (data.canOverride) setOverride((o) => ({ ...o, needed: true }));
      return;
    }
    setDone("Saved. The applicant has been told.");
    setComment("");
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-lg border border-[var(--line)] bg-white p-5">
      <h2 className="text-lg font-semibold text-[var(--navy)]">Decision</h2>
      <p className="text-sm text-[var(--stone)]">{STATUS_TEXT[cisStatus] ?? cisStatus}</p>
      {lastComment ? <p className="text-sm">Last comment: {lastComment}</p> : null}
      {reviewable ? (
        <>
          <textarea
            className="min-h-24 w-full rounded border border-[var(--line)] p-3 text-sm"
            placeholder="Write what the applicant should read. Needed to approve, to reject, and to ask for changes."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          {override.needed ? (
            <input
              className="w-full rounded border border-[var(--line)] p-2 text-sm"
              placeholder="Validation is incomplete. CEO or GM only: reason to approve anyway"
              value={override.reason}
              onChange={(e) => setOverride({ needed: true, reason: e.target.value })}
            />
          ) : null}
          <div className="flex flex-wrap gap-2">
            {cisStatus !== "under_review" ? (
              <button disabled={busy} onClick={() => act("start_review")} className="rounded border border-[var(--line)] px-4 py-2 text-sm">
                Start review
              </button>
            ) : null}
            <button disabled={busy} onClick={() => act("request_changes")} className="rounded border border-[var(--line)] px-4 py-2 text-sm">
              Ask for changes
            </button>
            <button disabled={busy} onClick={() => act("approve")} className="rounded bg-[var(--navy)] px-4 py-2 text-sm text-white">
              Approve
            </button>
            <button disabled={busy} onClick={() => act("reject")} className="rounded border border-red-300 px-4 py-2 text-sm text-red-800">
              Reject
            </button>
          </div>
        </>
      ) : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {done ? <p className="text-sm text-green-800">{done}</p> : null}
    </section>
  );
}
