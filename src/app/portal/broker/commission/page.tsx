import { PortalPage } from "@/components/portal/PortalPage";
import { IntermediaryCommission } from "@/components/portal/IntermediaryCommission";

export const dynamic = "force-dynamic";

export default function BrokerCommissionPage() {
  return (
    <PortalPage title="Commission" description="Your commission schedules: the rate per metric ton, each delivery, and when it is paid by TT.">
      <IntermediaryCommission kind="broker" />
    </PortalPage>
  );
}
