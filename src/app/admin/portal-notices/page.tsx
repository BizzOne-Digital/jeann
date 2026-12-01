import { requirePortalAccess } from "@/lib/auth/portal-access";
import { PortalPage } from "@/components/portal/PortalPage";
import { PortalNoticesEditor } from "@/components/admin/PortalNoticesEditor";
import { NOTICE_DEFINITIONS } from "@/lib/content/portal-notices";
import { getPortalNotices } from "@/lib/content/portal-notices-server";

export const dynamic = "force-dynamic";

/** Warnings and notices of the buyer portal. Edit the wording here; buyers see the new text straight away. */
export default async function PortalNoticesPage() {
  await requirePortalAccess("admin");
  const current = await getPortalNotices();
  const notices = NOTICE_DEFINITIONS.map((d) => ({
    key: d.key,
    label: d.label,
    where: d.where,
    defaultText: d.defaultText,
    stronger: d.stronger,
    current: current[d.key],
    edited: current[d.key] !== d.defaultText,
  }));
  return (
    <PortalPage title="Warnings & Notices" description="Edit the warnings the buyer sees in the portal, for example with stronger ICC wording. Changes show to buyers straight away.">
      <PortalNoticesEditor notices={notices} />
    </PortalPage>
  );
}
