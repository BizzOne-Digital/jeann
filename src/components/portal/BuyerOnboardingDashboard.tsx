"use client";

import { useEffect, useState } from "react";

type Step = {
  key: string;
  label: string;
  complete: boolean;
  required: boolean;
};

type PendingTerm = { key: string; version: number; title: string; body: string };

type Props = {
  organizationId: string;
  organizationName: string;
  orgStatus: string;
  onboardingStatus: string;
  verificationNotes?: string;
  steps: Step[];
  /** Terms still to be accepted. Registration only records the terms that existed on that day. */
  pendingTerms?: PendingTerm[];
  canTrade: boolean;
  cisStatus?: string;
  reviewComments?: string;
  /** The organization's own submission progress (never staff validation findings). */
  cisProgress?: {
    label: string;
    items: { key: string; label: string; complete: boolean }[];
  };
};

export function BuyerOnboardingDashboard({
  organizationId,
  organizationName,
  orgStatus,
  onboardingStatus,
  verificationNotes,
  steps,
  pendingTerms = [],
  canTrade,
  cisStatus,
  reviewComments,
  cisProgress,
}: Props) {
  const [emailCode, setEmailCode] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);

  async function resendEmail() {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/verify-email", { method: "PUT" });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Could not send code.");
      return;
    }
    setMessage(
      data.devCode
        ? `Dev code: ${data.devCode}`
        : `Verification code sent${data.sentTo ? ` to ${data.sentTo}` : ""}. Check your inbox and spam folder.`,
    );
  }

  const emailPending = !steps.find((s) => s.key === "email_verification")?.complete;

  // Send the code automatically the first time this page opens in a browser session.
  useEffect(() => {
    if (!emailPending) return;
    try {
      if (window.sessionStorage.getItem("fk-email-code-sent")) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem("fk-email-code-sent", "1");
      } catch {
        // storage unavailable: still send once per page load
      }
      void resendEmail();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailPending]);

  async function verifyEmail() {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: emailCode }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Invalid code.");
      return;
    }
    setMessage("Email verified. Updating your checklist…");
    window.setTimeout(() => window.location.reload(), 1200);
  }

  async function verifyPhone() {
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/verify-phone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: phoneCode }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Invalid code.");
      return;
    }
    setMessage("Phone verified. Updating your checklist…");
    window.setTimeout(() => window.location.reload(), 1200);
  }

  async function acceptTerms() {
    setLoading(true);
    setError(null);
    for (const term of pendingTerms) {
      const res = await fetch("/api/terms", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ termsKey: term.key, termsVersion: term.version, organizationId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setLoading(false);
        setError(data.error ?? "Could not record your acceptance. Please try again.");
        return;
      }
    }
    setLoading(false);
    setMessage("Thank you. Your acceptance is recorded. Updating your checklist…");
    window.setTimeout(() => window.location.reload(), 1000);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--navy)]">Buyer onboarding</h1>
        <p className="mt-2 text-sm text-[var(--stone)]">
          Complete verification and your company profile for {organizationName}. Trading functions unlock after
          admin approval.
        </p>
        <p className="mt-1 text-xs capitalize text-[var(--stone)]">
          Status: {orgStatus} / {onboardingStatus.replace(/_/g, " ")}
        </p>
      </div>

      {canTrade && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          Your organization is approved. Full portal features are available.
        </div>
      )}

      {(reviewComments || verificationNotes) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Admin feedback:</strong> {reviewComments || verificationNotes}
        </div>
      )}

      <ul className="space-y-3">
        {steps.map((step) => (
          <li
            key={step.key}
            className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-white px-4 py-3"
          >
            <span className="text-sm text-[var(--navy)]">{step.label}</span>
            <span
              className={`text-xs font-medium ${step.complete ? "text-green-700" : "text-[var(--stone)]"}`}
            >
              {step.complete ? "Complete" : step.required ? "Required" : "Optional"}
            </span>
          </li>
        ))}
      </ul>

      {pendingTerms.length > 0 && (
        <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <h2 className="font-medium text-[var(--navy)]">Accept the required terms</h2>
          <p className="text-sm text-[var(--stone)]">
            Please read the documents below and accept them to continue. This is needed before you can use the portal.
          </p>
          <div className="space-y-2">
            {pendingTerms.map((term) => (
              <details key={term.key} className="rounded border border-[var(--line)] bg-white p-3">
                <summary className="cursor-pointer text-sm font-medium text-[var(--navy)]">{term.title}</summary>
                <p className="mt-2 whitespace-pre-line text-sm text-[var(--stone)]">{term.body}</p>
              </details>
            ))}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>I have read and I accept: {pendingTerms.map((t) => t.title).join("; ")}.</span>
          </label>
          <button type="button" className="btn btn-primary text-sm" disabled={loading || !agreed} onClick={acceptTerms}>
            Accept and continue
          </button>
        </div>
      )}

      {!steps.find((s) => s.key === "email_verification")?.complete && (
        <div className="rounded-lg border border-[var(--line)] bg-white p-4 space-y-3">
          <h2 className="font-medium text-[var(--navy)]">Verify email</h2>
          <button type="button" className="btn btn-secondary text-sm" disabled={loading} onClick={resendEmail}>
            Send code
          </button>
          <input
            className="input w-full max-w-xs"
            placeholder="6-digit code"
            value={emailCode}
            onChange={(e) => setEmailCode(e.target.value)}
          />
          <button type="button" className="btn btn-primary text-sm" disabled={loading} onClick={verifyEmail}>
            Confirm email
          </button>
        </div>
      )}

      {steps.find((s) => s.key === "phone_verification")?.required &&
        !steps.find((s) => s.key === "phone_verification")?.complete && (
          <div className="rounded-lg border border-[var(--line)] bg-white p-4 space-y-3">
            <h2 className="font-medium text-[var(--navy)]">Verify phone</h2>
            <input
              className="input w-full max-w-xs"
              placeholder="6-digit code"
              value={phoneCode}
              onChange={(e) => setPhoneCode(e.target.value)}
            />
            <button type="button" className="btn btn-primary text-sm" disabled={loading} onClick={verifyPhone}>
              Confirm phone
            </button>
          </div>
        )}

      <div className="rounded-lg border border-[var(--line)] bg-white p-4">
        <h2 className="font-medium text-[var(--navy)]">Company profile</h2>
        <p className="mt-1 text-sm text-[var(--stone)]">
          Current submission: {(cisStatus ?? "not started").replace(/_/g, " ")}
        </p>
        {cisProgress ? (
          <div className="mt-3">
            <p className="text-sm font-medium text-[var(--navy)]">
              Company profile progress: {cisProgress.label}
            </p>
            <ul className="mt-2 space-y-1 text-sm">
              {cisProgress.items.map((s) => (
                <li key={s.key} className={s.complete ? "text-green-700" : "text-[var(--stone)]"}>
                  {s.complete ? "Done" : "To do"}: {s.label}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <a href="/portal/buyer/cis" className="btn btn-primary mt-4 inline-flex text-sm">
          {cisStatus === "changes_requested" ? "Revise company profile" : "Complete company profile"}
        </a>
      </div>

      {message && <p className="text-sm text-green-700">{message}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <input type="hidden" value={organizationId} readOnly />
    </div>
  );
}
