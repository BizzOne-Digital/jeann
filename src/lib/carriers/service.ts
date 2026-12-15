import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { writeAuditEvent } from "@/lib/audit/log";
import { CarrierConnection } from "@/models/CarrierConnection";
import { CarrierBooking } from "@/models/CarrierBooking";
import { CARRIER_CATALOG, catalogEntry } from "./registry";
import { CarrierError, type BookingRequest, type CarrierProvider } from "./provider";
import { createMockProvider } from "./mock-provider";

type Conn = { key: string; name?: string; custom?: boolean; status: string; accountOwner: string; notes?: string };

export type CarrierRow = {
  key: string;
  name: string;
  kind: string;
  headquarters: string;
  note?: string;
  custom: boolean;
  status: string;
  accountOwner: string;
  notes: string;
};

async function db() {
  if (!(await tryConnectMongo())) throw new CarrierError("The database is not available.", 503);
}

/** The built-in companies plus any the admin added, each with the admin's choices (default: not connected, Finekarts' account). */
export async function listCarriers(): Promise<CarrierRow[]> {
  await db();
  const rows = (await CarrierConnection.find({}).lean()) as unknown as Conn[];
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const built = CARRIER_CATALOG.map((c) => {
    const r = byKey.get(c.key);
    return { key: c.key, name: c.name, kind: c.kind, headquarters: c.headquarters, note: c.note, custom: false, status: r?.status ?? "not_connected", accountOwner: r?.accountOwner ?? "finekarts", notes: r?.notes ?? "" };
  });
  const added = rows
    .filter((r) => r.custom)
    .map((r) => ({ key: r.key, name: r.name ?? r.key, kind: "other", headquarters: "", note: undefined, custom: true, status: r.status, accountOwner: r.accountOwner, notes: r.notes ?? "" }));
  return [...built, ...added];
}

function slug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}

export async function addCustomCarrier(input: { name: string; actorUserId: string }) {
  await db();
  const key = slug(input.name);
  if (!key) throw new CarrierError("Enter the company name.", 422);
  if (catalogEntry(key) || (await CarrierConnection.exists({ key }))) throw new CarrierError("That company is already in the list.", 409);
  await CarrierConnection.create({ key, name: input.name.trim(), custom: true, status: "not_connected", accountOwner: "finekarts", updatedByUserId: input.actorUserId });
  await writeAuditEvent({ action: "carrier.added", targetType: "carrier", actorUserId: input.actorUserId, metadata: { carrierKey: key, name: input.name.trim() } });
  return key;
}

export async function updateCarrier(input: { key: string; status?: string; accountOwner?: string; notes?: string; actorUserId: string }) {
  await db();
  const known = catalogEntry(input.key) || (await CarrierConnection.exists({ key: input.key, custom: true }));
  if (!known) throw new CarrierError("Unknown company.", 404);
  if (input.status === "sandbox" || input.status === "live") {
    throw new CarrierError("A real connection to this company is not built yet. Use Test (simulated) until its access is granted and its connection is added.", 409);
  }
  const set: Record<string, unknown> = { updatedByUserId: input.actorUserId };
  if (input.status) set.status = input.status;
  if (input.accountOwner) set.accountOwner = input.accountOwner;
  if (input.notes !== undefined) set.notes = input.notes;
  const before = (await CarrierConnection.findOne({ key: input.key }).lean()) as unknown as Conn | null;
  await CarrierConnection.updateOne({ key: input.key }, { $set: set, $setOnInsert: { key: input.key, custom: false } }, { upsert: true });
  await writeAuditEvent({
    action: "carrier.settings_changed",
    targetType: "carrier",
    actorUserId: input.actorUserId,
    metadata: { carrierKey: input.key, before: { status: before?.status ?? "not_connected", accountOwner: before?.accountOwner ?? "finekarts" }, after: { status: input.status, accountOwner: input.accountOwner } },
  });
}

/** Only the simulated carrier exists today. A company set to sandbox or live is refused until its real connection is built. */
async function providerFor(key: string): Promise<{ provider: CarrierProvider; name: string; accountOwner: "finekarts" | "shipper" }> {
  const row = (await listCarriers()).find((c) => c.key === key);
  if (!row) throw new CarrierError("Unknown company.", 404);
  if (row.status === "disabled") throw new CarrierError("This company is switched off.", 409);
  if (row.status !== "test") throw new CarrierError("This company is not connected. Set it to Test (simulated) in Admin > Logistics companies.", 409);
  return { provider: createMockProvider(key), name: row.name, accountOwner: row.accountOwner as "finekarts" | "shipper" };
}

export async function createBooking(input: { transactionId: string; carrierKey: string; accountOwner?: "finekarts" | "shipper"; request: BookingRequest; actorUserId: string }) {
  await db();
  const { provider, name, accountOwner } = await providerFor(input.carrierKey);
  const result = await provider.createBooking(input.request);
  const owner = input.accountOwner ?? accountOwner;
  const now = new Date();
  const booking = await CarrierBooking.create({
    transactionId: new Types.ObjectId(input.transactionId),
    carrierKey: input.carrierKey,
    carrierName: name,
    accountOwner: owner,
    mode: provider.mode,
    reference: result.reference,
    status: result.status,
    request: { ...input.request, readyDate: input.request.readyDate ? new Date(input.request.readyDate) : undefined },
    history: [{ at: now, status: result.status, byUserId: new Types.ObjectId(input.actorUserId), note: "Booking created" }],
    createdByUserId: new Types.ObjectId(input.actorUserId),
  });
  await writeAuditEvent({
    action: "carrier_booking.created",
    targetType: "carrier_booking",
    targetId: String(booking._id),
    transactionId: input.transactionId,
    actorUserId: input.actorUserId,
    metadata: { carrierKey: input.carrierKey, reference: result.reference, accountOwner: owner, mode: provider.mode, origin: input.request.origin, destination: input.request.destination, containers: input.request.containers },
  });
  return booking.toObject();
}

export async function changeBooking(input: { transactionId: string; bookingId: string; action: "update" | "cancel"; request?: BookingRequest; note?: string; actorUserId: string }) {
  await db();
  const booking = await CarrierBooking.findOne({ _id: input.bookingId, transactionId: input.transactionId });
  if (!booking) throw new CarrierError("Booking not found.", 404);
  if (booking.status === "CANCELLED") throw new CarrierError("This booking is already cancelled.", 409);
  const { provider } = await providerFor(booking.carrierKey);
  let result;
  if (input.action === "cancel") {
    result = await provider.cancelBooking(booking.reference);
  } else {
    if (!input.request) throw new CarrierError("Enter the new booking details.", 422);
    result = await provider.updateBooking(booking.reference, input.request);
    booking.request = { ...input.request, readyDate: input.request.readyDate ? new Date(input.request.readyDate) : undefined } as never;
  }
  booking.status = result.status;
  booking.history.push({ at: new Date(), status: result.status, byUserId: new Types.ObjectId(input.actorUserId), note: input.note });
  await booking.save();
  await writeAuditEvent({
    action: input.action === "cancel" ? "carrier_booking.cancelled" : "carrier_booking.updated",
    targetType: "carrier_booking",
    targetId: String(booking._id),
    transactionId: input.transactionId,
    actorUserId: input.actorUserId,
    reason: input.note,
    metadata: { carrierKey: booking.carrierKey, reference: booking.reference, mode: booking.mode },
  });
  return booking.toObject();
}

export async function listBookings(transactionId: string) {
  await db();
  return CarrierBooking.find({ transactionId }).sort({ createdAt: -1 }).lean();
}

export async function quoteAndSchedule(carrierKey: string, request: BookingRequest) {
  await db();
  const { provider } = await providerFor(carrierKey);
  const [rates, schedules] = await Promise.all([provider.quoteRates(request), provider.schedules(request.origin, request.destination)]);
  return { rates, schedules };
}
