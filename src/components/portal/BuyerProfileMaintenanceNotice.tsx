import { getPortalNotices } from "@/lib/content/portal-notices-server";

/** The yellow banner of the buyer portal. Its wording is edited in the admin, under Warnings & Notices. */
export async function BuyerProfileMaintenanceNotice() {
  const notices = await getPortalNotices();
  return (
    <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      {notices.profile_maintenance}
    </p>
  );
}
