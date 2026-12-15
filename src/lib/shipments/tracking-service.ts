import { Types } from "mongoose";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";
import {
  normalizeProviderEventType,
  type NormalizedTrackingEvent,
} from "@/lib/shipments/tracking-provider";
import { registerCarrierWatch } from "@/lib/integrations/shipping-tracking-service";

export async function addTrackingReference(input: {
  shipmentLotId: string;
  provider: string;
  referenceType: string;
  trackingNumber: string;
  carrier?: string;
  hsCode?: string;
  companyName?: string;
  scac?: string;
  dataSource?: string;
  actorUserId: string;
}) {
  await tryConnectMongo();
  const { TrackingReference } = await import("@/models");

  const ref = await TrackingReference.create({
    hsCode: input.hsCode,
    companyName: input.companyName,
    shipmentLotId: new Types.ObjectId(input.shipmentLotId),
    provider: input.provider,
    referenceType: input.referenceType,
    trackingNumber: input.trackingNumber,
    carrier: input.carrier,
    dataSource: input.dataSource ?? "manual",
    active: true,
    createdByUserId: new Types.ObjectId(input.actorUserId),
  });

  await writeAuditEvent({
    action: "tracking.reference_created",
    targetType: "tracking_reference",
    targetId: String(ref._id),
    actorUserId: input.actorUserId,
    result: "success",
  });

  if (input.provider === "terminal49" || input.provider === "easypost") {
    try {
      await registerCarrierWatch({
        shipmentLotId: input.shipmentLotId,
        provider: input.provider,
        referenceType: input.referenceType,
        trackingNumber: input.trackingNumber,
        carrier: input.carrier,
        scac: input.scac,
        trackingReferenceId: String(ref._id),
      });
    } catch {
      /* tracking request may still be created asynchronously; ops can retry */
    }
  }

  return ref;
}

export async function recordTrackingEvent(input: {
  shipmentLotId: string;
  trackingReferenceId?: string;
  eventType: string;
  eventTimestamp: string;
  eventTimezone?: string;
  location?: string;
  description: string;
  source?: string;
  sourceReference?: string;
  confidence?: "confirmed" | "estimated";
  buyerVisible?: boolean;
  supplierVisible?: boolean;
  rawProviderStatus?: string;
  actorUserId?: string;
}) {
  await tryConnectMongo();
  const { ShipmentTrackingEvent } = await import("@/models");

  const normalizedType = normalizeProviderEventType(input.eventType);
  const confidence = input.confidence ?? "estimated";

  const existing = await ShipmentTrackingEvent.findOne({
    shipmentLotId: new Types.ObjectId(input.shipmentLotId),
    sourceReference: input.sourceReference,
    eventType: normalizedType,
    eventTimestamp: new Date(input.eventTimestamp),
  }).lean();

  if (existing) return existing;

  const event = await ShipmentTrackingEvent.create({
    shipmentLotId: new Types.ObjectId(input.shipmentLotId),
    trackingReferenceId: input.trackingReferenceId
      ? new Types.ObjectId(input.trackingReferenceId)
      : undefined,
    eventType: normalizedType,
    eventTimestamp: new Date(input.eventTimestamp),
    eventTimezone: input.eventTimezone ?? "UTC",
    location: input.location,
    description: input.description,
    source: input.source ?? "manual",
    sourceReference: input.sourceReference,
    confidence,
    rawProviderStatus: input.rawProviderStatus,
    buyerVisible: input.buyerVisible ?? false,
    supplierVisible: input.supplierVisible ?? false,
  });

  if (input.actorUserId) {
    await writeAuditEvent({
      action: "tracking.event_recorded",
      targetType: "shipment_tracking_event",
      targetId: String(event._id),
      actorUserId: input.actorUserId,
      result: "success",
    });
  }

  return event;
}

export async function getVisibleTrackingEvents(
  shipmentLotId: string | string[],
  viewerSide: "internal" | "buyer" | "supplier",
) {
  await tryConnectMongo();
  const { ShipmentTrackingEvent } = await import("@/models");

  const ids = (Array.isArray(shipmentLotId) ? shipmentLotId : [shipmentLotId]).map((i) => new Types.ObjectId(i));
  const query: Record<string, unknown> = {
    shipmentLotId: ids.length === 1 ? ids[0] : { $in: ids },
  };
  if (viewerSide === "buyer") query.buyerVisible = true;
  if (viewerSide === "supplier") query.supplierVisible = true;

  return ShipmentTrackingEvent.find(query).sort({ eventTimestamp: -1 }).limit(100).lean();
}

export function normalizeWebhookEvents(
  payload: { events?: Array<Record<string, unknown>> },
): NormalizedTrackingEvent[] {
  const results: NormalizedTrackingEvent[] = [];
  for (const raw of payload.events ?? []) {
    const eventType = normalizeProviderEventType(String(raw.eventType ?? raw.status ?? "exception"));
    const ts = raw.eventTimestamp ?? raw.timestamp;
    if (!ts) continue;
    results.push({
      eventType,
      eventTimestamp: new Date(String(ts)),
      location: raw.location ? String(raw.location) : undefined,
      description: String(raw.description ?? raw.status ?? eventType),
      source: "webhook",
      sourceReference: raw.id ? String(raw.id) : undefined,
      confirmedStatus: raw.confidence === "confirmed",
      estimatedStatus: raw.confidence !== "confirmed",
      rawProviderStatus: raw.status ? String(raw.status) : undefined,
    });
  }
  return results;
}

/**
 * The BL was switched (often at sea): the shipment follows the new number, the old one stays as history
 * with the date and the reason, so the whole chain of references can be shown in a dispute.
 */
export async function replaceTrackingReference(input: {
  shipmentLotId: string;
  referenceId: string;
  trackingNumber: string;
  hsCode?: string;
  companyName?: string;
  reason: string;
  actorUserId: string;
}) {
  await tryConnectMongo();
  const { TrackingReference } = await import("@/models");
  const old = await TrackingReference.findOne({ _id: input.referenceId, shipmentLotId: new Types.ObjectId(input.shipmentLotId), active: true });
  if (!old) throw new Error("reference_not_found");

  const fresh = await addTrackingReference({
    shipmentLotId: input.shipmentLotId,
    provider: old.provider,
    referenceType: old.referenceType,
    trackingNumber: input.trackingNumber,
    carrier: old.carrier,
    hsCode: input.hsCode ?? old.hsCode,
    companyName: input.companyName ?? old.companyName,
    dataSource: old.dataSource,
    actorUserId: input.actorUserId,
  });
  old.active = false;
  old.supersededByReferenceId = fresh._id;
  old.supersededAt = new Date();
  old.supersedeReason = input.reason;
  await old.save();
  await writeAuditEvent({
    action: "tracking.reference_replaced",
    targetType: "tracking_reference",
    targetId: String(old._id),
    actorUserId: input.actorUserId,
    result: "success",
    metadata: { newReferenceId: String(fresh._id), reason: input.reason },
  });
  return fresh;
}

/**
 * The HS code on the BL changed. The number stays the same, so tracking carries on without a break,
 * and the earlier code is kept so the shipment can still be found with it.
 */
export async function updateTrackingHsCode(input: {
  shipmentLotId: string;
  referenceId: string;
  hsCode: string;
  reason?: string;
  actorUserId: string;
}) {
  await tryConnectMongo();
  const { TrackingReference } = await import("@/models");
  const ref = await TrackingReference.findOne({ _id: input.referenceId, shipmentLotId: new Types.ObjectId(input.shipmentLotId) });
  if (!ref) throw new Error("reference_not_found");
  const next = input.hsCode.trim();
  if (ref.hsCode && ref.hsCode !== next) {
    ref.hsCodeHistory = [
      ...(ref.hsCodeHistory ?? []),
      { hsCode: ref.hsCode, changedAt: new Date(), changedByUserId: new Types.ObjectId(input.actorUserId), reason: input.reason },
    ];
  }
  ref.hsCode = next;
  await ref.save();
  await writeAuditEvent({
    action: "tracking.hs_code_changed",
    targetType: "tracking_reference",
    targetId: String(ref._id),
    actorUserId: input.actorUserId,
    result: "success",
    metadata: { reason: input.reason },
  });
  return ref;
}

/**
 * The Bill of Lading was issued (by the supplier or the logistics company) and uploaded with its number:
 * tracking starts for this shipment, and so for this transaction. If the number is already tracked nothing is added.
 */
export async function startTrackingFromBill(input: {
  shipmentLotId: string;
  blNumber: string;
  hsCode?: string;
  companyName?: string;
  documentId: string;
  actorUserId: string;
}) {
  await tryConnectMongo();
  const { TrackingReference } = await import("@/models");
  const number = input.blNumber.trim();
  const existing = await TrackingReference.findOne({ shipmentLotId: new Types.ObjectId(input.shipmentLotId), trackingNumber: number, active: true }).lean();
  if (existing) return { started: false as const };
  const { isTerminal49Configured } = await import("@/lib/integrations/providers/terminal49/client");
  const provider = isTerminal49Configured() ? "terminal49" : "manual";
  const ref = await addTrackingReference({
    shipmentLotId: input.shipmentLotId,
    provider,
    referenceType: "bill_of_lading",
    trackingNumber: number,
    hsCode: input.hsCode?.trim() || undefined,
    companyName: input.companyName?.trim() || undefined,
    dataSource: provider === "manual" ? "manual" : "terminal49",
    actorUserId: input.actorUserId,
  });
  await TrackingReference.updateOne({ _id: ref._id }, { $set: { startedFromDocumentId: new Types.ObjectId(input.documentId) } });
  return { started: true as const, referenceId: String(ref._id) };
}
