import { createHash } from "crypto";
import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { trackingGroupLotIds } from "@/lib/shipments/tracking-group";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json | undefined };

/** The same bytes for the same content, whatever the key order. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  const obj = value as Record<string, unknown>;
  return "{" + Object.keys(obj).filter((k) => obj[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(obj[k])).join(",") + "}";
}

export function hashCheck(prevHash: string, body: Record<string, unknown>): string {
  return createHash("sha256").update(prevHash + "|" + stableStringify(body)).digest("hex");
}

type TrackingView = {
  references: { trackingNumber: string; provider: string; carrier?: string }[];
  snapshot: { status?: string; carrier?: string; eta?: string; liveTracking?: boolean; milestones?: { label: string; occurredAt?: string; locationLabel?: string }[] } | null;
  events: { eventTimestamp: Date | string; location?: string; eventLabel?: string }[];
  liveEnabled: boolean;
};

const RECENT_MS = 15 * 60 * 1000;

/**
 * Save what this person's tracking showed right now. "opened" is saved at most once every 15 minutes per person;
 * an explicit "refresh" is always saved.
 */
export async function recordTrackingCheck(input: {
  lotId: string;
  userId: string;
  organizationId?: string;
  viewerSide: "internal" | "buyer" | "supplier";
  trigger: "opened" | "refresh";
  view: TrackingView;
}) {
  await tryConnectMongo();
  const { TrackingCheck, ShipmentLot, TrackingReference } = await import("@/models");
  const lotObjectId = new Types.ObjectId(input.lotId);

  const lot = await ShipmentLot.findById(lotObjectId).select("transactionId").lean();
  const ref = input.view.references[0];
  const refDoc = ref ? await TrackingReference.findOne({ trackingNumber: ref.trackingNumber, active: true }).select("hsCode").lean() : null;
  // Opening again within 15 minutes adds nothing, unless the number or the HS code changed in between.
  if (input.trigger === "opened") {
    const recent = await TrackingCheck.findOne({
      shipmentLotId: lotObjectId,
      checkedByUserId: new Types.ObjectId(input.userId),
      checkedAt: { $gt: new Date(Date.now() - RECENT_MS) },
    })
      .sort({ checkedAt: -1 })
      .select("trackingNumber hsCode")
      .lean();
    if (recent && (recent.trackingNumber ?? undefined) === ref?.trackingNumber && (recent.hsCode ?? undefined) === (refDoc?.hsCode ?? undefined)) return null;
  }
  const events = [...input.view.events].sort((a, b) => +new Date(b.eventTimestamp) - +new Date(a.eventTimestamp));
  const lastEvent = events[0];
  const milestones = input.view.snapshot?.milestones ?? [];
  const lastMilestone = [...milestones].reverse().find((m) => m.occurredAt);
  const checkedAt = new Date();

  const body = {
    shipmentLotId: input.lotId,
    checkedByUserId: input.userId,
    viewerSide: input.viewerSide,
    trigger: input.trigger,
    trackingNumber: ref?.trackingNumber,
    hsCode: refDoc?.hsCode,
    provider: ref?.provider,
    status: input.view.snapshot?.status,
    lastLocation: lastMilestone?.locationLabel ?? lastEvent?.location,
    lastEventAt: (lastMilestone?.occurredAt ?? lastEvent?.eventTimestamp) ? new Date((lastMilestone?.occurredAt ?? lastEvent?.eventTimestamp) as string | Date).toISOString() : undefined,
    eta: input.view.snapshot?.eta,
    eventCount: events.length,
    liveData: Boolean(input.view.snapshot?.liveTracking),
    milestones,
    events: events.slice(0, 50).map((e) => ({ at: new Date(e.eventTimestamp).toISOString(), label: e.eventLabel, location: e.location })),
    checkedAt: checkedAt.toISOString(),
  } as Record<string, unknown>;

  const prev = await TrackingCheck.findOne({ shipmentLotId: lotObjectId }).sort({ checkedAt: -1, _id: -1 }).select("hash").lean();
  const prevHash = prev?.hash ?? "";
  const hash = hashCheck(prevHash, body);

  return TrackingCheck.create({
    shipmentLotId: lotObjectId,
    transactionId: lot?.transactionId,
    organizationId: input.organizationId ? new Types.ObjectId(input.organizationId) : undefined,
    checkedByUserId: new Types.ObjectId(input.userId),
    viewerSide: input.viewerSide,
    trigger: input.trigger,
    trackingNumber: ref?.trackingNumber,
    hsCode: refDoc?.hsCode,
    provider: ref?.provider,
    carrier: ref?.carrier ?? input.view.snapshot?.carrier,
    status: input.view.snapshot?.status,
    lastLocation: body.lastLocation as string | undefined,
    lastEventAt: body.lastEventAt ? new Date(body.lastEventAt as string) : undefined,
    eta: input.view.snapshot?.eta ? new Date(input.view.snapshot.eta) : undefined,
    eventCount: events.length,
    liveData: Boolean(input.view.snapshot?.liveTracking),
    snapshot: body as unknown as Record<string, Json>,
    prevHash,
    hash,
    checkedAt,
  });
}

/**
 * The saved checks of one shipment, oldest first, and whether the chain is still intact.
 * Buyer and supplier both read the same record and only ever see "Buyer", "Supplier" or "Finekarts" as the one who checked.
 */
export async function listTrackingEvidence(lotId: string, viewer: "internal" | "buyer" | "supplier") {
  await tryConnectMongo();
  const { TrackingCheck } = await import("@/models");
  const group = await trackingGroupLotIds(lotId);
  const rows = await TrackingCheck.find({ shipmentLotId: { $in: group.map((g) => new Types.ObjectId(g)) } })
    .sort({ checkedAt: 1, _id: 1 })
    .lean();
  // Each shipment keeps its own chain; the record is intact only when every chain is.
  const prevByLot = new Map<string, string>();
  let intact = true;
  for (const r of rows) {
    const key = String(r.shipmentLotId);
    const prev = prevByLot.get(key) ?? "";
    const snap = r.snapshot as Record<string, unknown>;
    const same =
      (r.trackingNumber ?? undefined) === (snap.trackingNumber as string | undefined) &&
      (r.hsCode ?? undefined) === (snap.hsCode as string | undefined) &&
      (r.status ?? undefined) === (snap.status as string | undefined) &&
      (r.lastLocation ?? undefined) === (snap.lastLocation as string | undefined) &&
      (r.lastEventAt ? new Date(r.lastEventAt).toISOString() : undefined) === (snap.lastEventAt as string | undefined) &&
      (r.eta ? new Date(r.eta).toISOString() : undefined) === ((snap.eta as string | undefined) ? new Date(snap.eta as string).toISOString() : undefined) &&
      r.eventCount === snap.eventCount &&
      r.liveData === snap.liveData &&
      r.viewerSide === snap.viewerSide &&
      String(r.checkedByUserId) === snap.checkedByUserId &&
      new Date(r.checkedAt).toISOString() === snap.checkedAt;
    if (!(same && r.prevHash === prev && hashCheck(r.prevHash, snap) === r.hash)) intact = false;
    prevByLot.set(key, r.hash);
  }
  const label = { internal: "Finekarts", buyer: "Buyer", supplier: "Supplier" } as const;
  return {
    intact,
    shared: group.length > 1,
    checks: rows.map((r) => ({
      id: String(r._id),
      checkedAt: r.checkedAt,
      checkedBy: label[r.viewerSide as "internal" | "buyer" | "supplier"],
      ...(viewer === "internal" ? { checkedByUserId: String(r.checkedByUserId) } : {}),
      trigger: r.trigger,
      trackingNumber: r.trackingNumber,
      hsCode: r.hsCode,
      carrier: r.carrier,
      status: r.status,
      lastLocation: r.lastLocation,
      lastEventAt: r.lastEventAt,
      eta: r.eta,
      eventCount: r.eventCount,
      liveData: r.liveData,
      hash: r.hash,
    })),
  };
}
