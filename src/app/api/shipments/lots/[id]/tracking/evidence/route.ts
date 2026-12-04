import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { ForbiddenError } from "@/lib/auth/errors";
import { assertShipmentLotAccess } from "@/lib/shipments/access";
import { listTrackingEvidence } from "@/lib/shipments/tracking-evidence";

export const runtime = "nodejs";

/** The saved tracking checks of this shipment. The buyer, the supplier and Finekarts read the same record. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "shipments:read" });
    if ("error" in auth) return auth.error;
    const { id } = await params;
    const { roles } = await assertShipmentLotAccess(auth.ctx.userId, id);
    const side = auth.ctx.isInternal
      ? "internal"
      : roles.some((r) => r.startsWith("buyer_"))
        ? "buyer"
        : roles.some((r) => r.startsWith("supplier_"))
          ? "supplier"
          : null;
    if (!side) throw new ForbiddenError("Shipment access denied for this role");
    return NextResponse.json(await listTrackingEvidence(id, side));
  } catch (error) {
    return handleApiError(error);
  }
}
