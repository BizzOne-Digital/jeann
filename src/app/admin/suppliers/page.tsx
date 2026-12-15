import Link from "next/link";
import { requirePortalAccess } from "@/lib/auth/portal-access";
import { PortalPage } from "@/components/portal/PortalPage";
import { SupplierProductsEditor } from "@/components/admin/SupplierProductsEditor";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; className: string }> = {
  verified: { label: "Verified: orders can be forwarded", className: "bg-green-100 text-green-800" },
  pending: { label: "Onboarding", className: "bg-amber-100 text-amber-800" },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800" },
  suspended: { label: "Suspended", className: "bg-red-100 text-red-800" },
};

/**
 * The list of suppliers. After onboarding a supplier is verified and appears in the list the order desk offers when an order
 * arrives; the products recorded here decide which suppliers are listed first for which order.
 */
export default async function AdminSuppliersPage() {
  await requirePortalAccess("admin");
  const ready = await tryConnectMongo();
  let suppliers: Array<{ id: string; name: string; country: string; status: string; supplied: string[] }> = [];
  let products: Array<{ id: string; name: string }> = [];
  if (ready) {
    const { Organization, Product } = await import("@/models");
    const [orgs, prods] = await Promise.all([
      Organization.find({ type: "supplier", deletedAt: null }).sort({ createdAt: -1 }).limit(200).lean(),
      Product.find({ deletedAt: null }).select("name").sort({ name: 1 }).limit(500).lean(),
    ]);
    suppliers = orgs.map((o) => ({
      id: String(o._id),
      name: o.legalName,
      country: o.country,
      status: o.status,
      supplied: (o.suppliedProductIds ?? []).map(String),
    }));
    products = prods.map((p: { _id: unknown; name: string }) => ({ id: String(p._id), name: p.name }));
  }
  const verified = suppliers.filter((s) => s.status === "verified").length;

  return (
    <PortalPage
      title="Supplier Organizations"
      description="The list of suppliers. A verified supplier appears in the list the order desk offers when an order arrives, and the products ticked here decide who is listed first."
    >
      <div className="space-y-4">
        <p className="text-sm text-[var(--stone)]">
          {suppliers.length} supplier{suppliers.length === 1 ? "" : "s"}, {verified} verified.
        </p>
        {suppliers.length === 0 ? (
          <p className="rounded-lg border border-[var(--line)] bg-white p-5 text-sm text-[var(--stone)]">
            No supplier has registered yet. Invite one in Invitations, or wait for a supplier to register in the supplier portal.
          </p>
        ) : (
          <ul className="space-y-3">
            {suppliers.map((s) => (
              <li key={s.id} className="space-y-3 rounded-lg border border-[var(--line)] bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link className="font-semibold text-[var(--navy)] underline" href={`/admin/organizations/${s.id}`}>
                      {s.name}
                    </Link>
                    <p className="text-xs text-[var(--stone)]">{s.country}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-medium ${(STATUS[s.status] ?? STATUS.pending).className}`}>
                    {(STATUS[s.status] ?? STATUS.pending).label}
                  </span>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-[var(--navy)]">Products this supplier supplies</p>
                  <SupplierProductsEditor supplierId={s.id} products={products} selected={s.supplied} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PortalPage>
  );
}
