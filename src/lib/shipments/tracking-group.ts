import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";

/**
 * The buyer's shipment and the supplier's shipment are two lots. When staff confirm an allocation between them
 * they are the same physical cargo, and they share one tracking and one evidence record.
 * Returns the id of the lot itself and of every lot linked to it. Only the staff-confirmed link counts.
 */
export async function trackingGroupLotIds(lotId: string): Promise<string[]> {
  await tryConnectMongo();
  const { ShipmentLotAllocation } = await import("@/models");
  const id = new Types.ObjectId(lotId);
  const links = await ShipmentLotAllocation.find({
    $or: [{ buyerShipmentLotId: id }, { supplierShipmentLotId: id }],
    allocationStatus: { $in: ["confirmed", "partially_fulfilled", "fulfilled"] },
  })
    .select("buyerShipmentLotId supplierShipmentLotId")
    .lean();
  const ids = new Set<string>([lotId]);
  for (const l of links) {
    ids.add(String(l.buyerShipmentLotId));
    ids.add(String(l.supplierShipmentLotId));
  }
  return [...ids];
}
