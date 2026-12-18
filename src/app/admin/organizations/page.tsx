import Link from "next/link";
import { requirePortalAccess } from "@/lib/auth/portal-access";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { PortalPage } from "@/components/portal/PortalPage";

export const dynamic = "force-dynamic";

const TYPE_LABEL: Record<string, string> = { agent: "Agent", broker: "Broker", supplier: "Supplier" };

const STATUS_LABEL: Record<string, string> = {
  email_verification_pending: "Setting up the account",
  cis_kyb_submitted: "Profile submitted, waiting for review",
  under_review: "Under review",
  changes_requested: "Waiting for the applicant to change something",
  approved: "Approved",
  rejected: "Rejected",
};

/** Agents, brokers and suppliers waiting for company-profile review. Buyers keep their own list under Buyer Organizations. */
export default async function AdminOrganizationsPage() {
  await requirePortalAccess("admin");
  const ready = await tryConnectMongo();
  let rows: Array<{ id: string; name: string; type: string; country: string; status: string; waiting: boolean }> = [];
  if (ready) {
    const { Organization } = await import("@/models");
    const orgs = await Organization.find({ type: { $in: ["agent", "broker", "supplier"] }, deletedAt: null })
      .sort({ createdAt: -1 })
      .limit(300)
      .lean();
    rows = orgs.map((o) => ({
      id: String(o._id),
      name: o.legalName,
      type: o.type,
      country: o.country,
      status: o.onboardingStatus ?? "email_verification_pending",
      waiting: o.onboardingStatus === "cis_kyb_submitted",
    }));
    // The ones that need an answer come first.
    rows.sort((a, b) => Number(b.waiting) - Number(a.waiting));
  }
  const waiting = rows.filter((r) => r.waiting).length;

  return (
    <PortalPage
      title="Agents, brokers and suppliers"
      description="Review the company profile and documents of an agent, broker or supplier, then approve, reject or ask for changes."
    >
      <div className="space-y-4">
        <p className="text-sm text-[var(--stone)]">
          {rows.length} organization{rows.length === 1 ? "" : "s"}, {waiting} waiting for your review.
        </p>
        {rows.length === 0 ? (
          <p className="rounded-lg border border-[var(--line)] bg-white p-5 text-sm text-[var(--stone)]">
            None yet. Invite an agent, broker or supplier in Invitations.
          </p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-white p-4">
                <div>
                  <Link className="font-semibold text-[var(--navy)] underline" href={`/admin/organizations/${r.id}`}>
                    {r.name}
                  </Link>
                  <p className="text-xs text-[var(--stone)]">
                    {TYPE_LABEL[r.type] ?? r.type} · {r.country}
                  </p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${r.waiting ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700"}`}>
                  {STATUS_LABEL[r.status] ?? r.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PortalPage>
  );
}
