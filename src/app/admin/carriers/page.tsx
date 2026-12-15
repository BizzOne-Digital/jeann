import { PortalPage } from "@/components/portal/PortalPage";
import { CarrierManager } from "@/components/admin/CarrierManager";

export const dynamic = "force-dynamic";

export default function CarriersAdminPage() {
  return (
    <PortalPage
      title="Logistics companies"
      description="The companies you can book shipments with. Choose which are switched on and whose carrier account bookings are made under. Passwords and keys are never entered here."
    >
      <CarrierManager />
    </PortalPage>
  );
}
