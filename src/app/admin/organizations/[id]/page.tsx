import { notFound } from "next/navigation";
import { Types } from "mongoose";
import { requirePortalAccess } from "@/lib/auth/portal-access";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { PortalPage } from "@/components/portal/PortalPage";
import { AdminOrganizationReview } from "@/components/admin/AdminOrganizationReview";
import { AdminKybPanel } from "@/components/admin/AdminKybPanel";
import { OrganizationProfileSummary } from "@/components/admin/OrganizationProfileSummary";
import { loadStaffKybView } from "@/lib/kyb/kyb-service";

export const dynamic = "force-dynamic";

export default async function AdminOrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePortalAccess("admin");
  const { id } = await params;
  if (!Types.ObjectId.isValid(id) || !(await tryConnectMongo())) notFound();

  const { Organization, CisProfile, KybDocument } = await import("@/models");
  const org = await Organization.findById(id).lean();
  // Buyers are reviewed on their own page; internal organizations are not reviewed here.
  if (!org || org.deletedAt || org.type === "internal" || org.type === "banking_adviser") notFound();
  if (org.type === "buyer") notFound();

  const cis = await CisProfile.findOne({ organizationId: org._id }).sort({ version: -1 }).lean();
  const docs = await KybDocument.find({ organizationId: org._id, deletedAt: null }).sort({ createdAt: -1 }).lean();
  const kybView = await loadStaffKybView(id);

  const rows: Array<[string, string]> = [
    ["Legal name", cis?.legalName || org.legalName],
    ["Registration number", cis?.registrationNumber || org.registrationNumber || "-"],
    ["Jurisdiction", cis?.jurisdiction || "-"],
    ["Corporate email", cis?.corporateEmail || "-"],
    ["Country", org.country],
    ...(org.type === "agent" ? ([["Agent ID", org.agentNumber ?? "Not given yet (opens with the agent's first visit, or run the Agent ID catch-up)"]] as Array<[string, string]>) : []),
  ];

  return (
    <PortalPage title={org.legalName} description={`Review this ${org.type}. The applicant sees your comment and is told by email.`}>
      <div className="space-y-6">
        <dl className="grid gap-2 rounded-lg border border-[var(--line)] bg-white p-5 text-sm sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-[var(--stone)]">{k}</dt>
              <dd className="font-medium text-[var(--navy)]">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="rounded-lg border border-[var(--line)] bg-white p-5 text-sm">
          <p className="mb-2 font-semibold text-[var(--navy)]">Documents uploaded ({docs.length})</p>
          {docs.length === 0 ? (
            <p className="text-[var(--stone)]">No document yet.</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5">
              {docs.map((d) => (
                <li key={String(d._id)}>
                  {d.documentType.replace(/_/g, " ")}: {d.filename}
                </li>
              ))}
            </ul>
          )}
        </div>
        <OrganizationProfileSummary organizationId={id} />
        <AdminOrganizationReview
          organizationId={id}
          cisProfileId={cis ? String(cis._id) : null}
          cisStatus={cis?.status ?? "none"}
          lastComment={cis?.reviewComments ?? ""}
        />
        <div>
          <h2 className="mb-3 text-xl font-semibold text-[var(--navy)]">KYB and company validation</h2>
          <AdminKybPanel organizationId={id} initial={JSON.parse(JSON.stringify(kybView))} />
        </div>
      </div>
    </PortalPage>
  );
}
