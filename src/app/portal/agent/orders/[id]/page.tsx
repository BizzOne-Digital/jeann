import { PortalPage } from "@/components/portal/PortalPage";
import { AgentOrderWorkspace } from "@/components/portal/AgentOrderWorkspace";

export const dynamic = "force-dynamic";

export default async function AgentOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PortalPage title="Order" description="Follow the order of your buyer, receive documents from Finekarts and pass the buyer's documents on.">
      <AgentOrderWorkspace orderId={id} />
    </PortalPage>
  );
}
