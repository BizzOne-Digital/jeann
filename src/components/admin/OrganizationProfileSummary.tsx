import Link from "next/link";
import { Types } from "mongoose";
import { cleanDocumentDetails, fieldsForKind, type OrgKind } from "@/lib/organizations/document-details";

const KINDS: OrgKind[] = ["buyer", "supplier", "agent", "broker"];

/**
 * The account's master record for staff: the company details it entered in its own portal (they fill its documents), and
 * every order on the account with its transaction number. Staff only; a portal user never gets this view of another account.
 */
export async function OrganizationProfileSummary({ organizationId }: { organizationId: string }) {
  const { Organization, Transaction } = await import("@/models");
  const org = await Organization.findById(organizationId).select("type documentDetails").lean();
  if (!org || !KINDS.includes(org.type as OrgKind)) return null;
  const kind = org.type as OrgKind;
  const details = cleanDocumentDetails(kind, org.documentDetails as Record<string, unknown> | undefined) as Record<string, string | undefined>;
  const fields = fieldsForKind(kind);
  const orders = await Transaction.find({ organizationId: new Types.ObjectId(organizationId) })
    .sort({ createdAt: -1 })
    .limit(50)
    .select("transactionNumber status workflowStatus")
    .lean();

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-[var(--line)] bg-white p-5 text-sm">
        <h2 className="mb-3 text-lg font-semibold text-[var(--navy)]">Company details used in documents</h2>
        <dl className="grid gap-2 sm:grid-cols-2">
          {fields.map((f) => (
            <div key={f.key}>
              <dt className="text-xs text-[var(--stone)]">{f.label}</dt>
              <dd className={details[f.key] ? "font-medium text-[var(--navy)]" : "text-red-700"}>{details[f.key] ?? "Not entered yet"}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="rounded-lg border border-[var(--line)] bg-white p-5 text-sm">
        <h2 className="mb-3 text-lg font-semibold text-[var(--navy)]">Orders on this account ({orders.length})</h2>
        {orders.length === 0 ? (
          <p className="text-[var(--stone)]">No order yet.</p>
        ) : (
          <ul className="space-y-1">
            {orders.map((t) => (
              <li key={String(t._id)}>
                <Link className="font-medium text-[var(--navy)] underline" href={`/admin/transactions/${String(t._id)}`}>
                  {t.transactionNumber}
                </Link>{" "}
                <span className="text-xs text-[var(--stone)]">{String(t.workflowStatus ?? t.status).replace(/_/g, " ")}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
