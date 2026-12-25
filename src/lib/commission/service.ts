import { Types } from "mongoose";
import { customAlphabet } from "nanoid";
import { writeAuditEvent } from "@/lib/audit/log";
import { notifyUser } from "@/lib/notifications/service";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { BASE_RATE_PER_MT, CAP_PER_MT, deliveryAmount, validateRate } from "@/lib/commission/rules";

export class CommissionError extends Error {
  constructor(message: string, public status = 422) {
    super(message);
  }
}

const refId = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 6);

/** The base rate and cap in force: what a manager saved, otherwise the starting values. */
export async function getCommissionRules(): Promise<{ base: number; cap: number }> {
  await tryConnectMongo();
  const { CommissionSettings } = await import("@/models");
  const row = await CommissionSettings.findOne({ key: "default" }).lean();
  return { base: row?.baseRatePerMt ?? BASE_RATE_PER_MT, cap: row?.capPerMt ?? CAP_PER_MT };
}

export async function saveCommissionRules(base: number, cap: number, actorUserId: string) {
  await tryConnectMongo();
  const { CommissionSettings } = await import("@/models");
  const before = await getCommissionRules();
  await CommissionSettings.findOneAndUpdate(
    { key: "default" },
    { $set: { baseRatePerMt: base, capPerMt: cap, updatedByUserId: new Types.ObjectId(actorUserId) }, $setOnInsert: { key: "default" } },
    { upsert: true },
  );
  await writeAuditEvent({
    action: "commission.rules_changed",
    targetType: "commission_settings",
    targetId: "default",
    actorUserId,
    result: "success",
    metadata: { before, after: { base, cap } },
  });
}

export type ScheduleInput = {
  organizationId: string;
  transactionId?: string;
  contractReference?: string;
  commodity: string;
  totalMt: number;
  ratePerMt: number;
  currency: "USD" | "CAD";
  deliveries: { plannedMt: number; plannedDate?: string }[];
  notes?: string;
};

export async function createCommissionSchedule(input: ScheduleInput, actorUserId: string) {
  const rules = await getCommissionRules();
  const rateError = validateRate(input.ratePerMt, rules.cap);
  if (rateError) throw new CommissionError(rateError);
  if (!input.deliveries.length) throw new CommissionError("Add at least one delivery.");
  await tryConnectMongo();
  const { Organization, CommissionSchedule, Transaction } = await import("@/models");
  const org = await Organization.findById(input.organizationId).select("type legalName").lean();
  if (!org || (org.type !== "agent" && org.type !== "broker")) throw new CommissionError("Choose an agent or a broker account.");
  if (input.transactionId) {
    const tx = await Transaction.exists({ _id: input.transactionId });
    if (!tx) throw new CommissionError("That order was not found.", 404);
  }
  const schedule = await CommissionSchedule.create({
    reference: `CS-${new Date().getUTCFullYear()}-${refId()}`,
    intermediaryOrganizationId: new Types.ObjectId(input.organizationId),
    intermediaryKind: org.type,
    transactionId: input.transactionId ? new Types.ObjectId(input.transactionId) : undefined,
    contractReference: input.contractReference,
    commodity: input.commodity,
    totalMt: input.totalMt,
    ratePerMt: input.ratePerMt,
    currency: input.currency,
    deliveries: input.deliveries.map((d, i) => ({
      sequence: i + 1,
      plannedMt: d.plannedMt,
      plannedDate: d.plannedDate ? new Date(d.plannedDate) : undefined,
      status: "scheduled",
    })),
    notes: input.notes,
    createdByUserId: new Types.ObjectId(actorUserId),
  });
  await writeAuditEvent({
    action: "commission.schedule_issued",
    targetType: "commission_schedule",
    targetId: String(schedule._id),
    actorUserId,
    organizationId: input.organizationId,
    result: "success",
    metadata: { reference: schedule.reference, ratePerMt: input.ratePerMt, currency: input.currency },
  });
  await notifyMembers(input.organizationId, schedule.reference, "A commission schedule was issued", "Finekarts issued a commission schedule for you. Open Commission in your portal to see it.", org.type);
  return schedule;
}

async function notifyMembers(organizationId: string, reference: string, title: string, body: string, kind: string) {
  try {
    const { OrganizationMembership } = await import("@/models");
    const members = await OrganizationMembership.find({ organizationId, status: "active", deletedAt: null }).select("userId").lean();
    for (const m of members) {
      await notifyUser({ userId: String(m.userId), type: "commission_update", title, body: `${body} (${reference})`, href: `/portal/${kind}/commission` });
    }
  } catch {
    /* a failed notification never blocks the commission record */
  }
}

/** A delivery has been discharged and the buyer's cleared funds are in: the commission for that delivery is earned. */
export async function markDeliveryEarned(scheduleId: string, sequence: number, dischargedMt: number, actorUserId: string) {
  await tryConnectMongo();
  const { CommissionSchedule } = await import("@/models");
  const s = await CommissionSchedule.findById(scheduleId);
  if (!s || s.status !== "active") throw new CommissionError("Schedule not found.", 404);
  const d = s.deliveries.find((x: { sequence: number }) => x.sequence === sequence);
  if (!d) throw new CommissionError("Delivery not found.", 404);
  if (d.status !== "scheduled") throw new CommissionError("This delivery is already " + d.status + ".", 409);
  if (!(dischargedMt > 0)) throw new CommissionError("Enter the net metric tons discharged.");
  d.dischargedMt = dischargedMt;
  d.amount = deliveryAmount(s.ratePerMt, dischargedMt);
  d.status = "earned";
  d.earnedAt = new Date();
  await s.save();
  await writeAuditEvent({ action: "commission.delivery_earned", targetType: "commission_schedule", targetId: scheduleId, actorUserId, result: "success", metadata: { sequence, dischargedMt, amount: d.amount } });
  await notifyMembers(String(s.intermediaryOrganizationId), s.reference, "Commission earned", `Delivery ${sequence} is earned: ${d.amount} ${s.currency}. Payment follows by TT within three business days.`, s.intermediaryKind);
  return s;
}

export async function markDeliveryPaid(scheduleId: string, sequence: number, paymentReference: string, actorUserId: string) {
  await tryConnectMongo();
  const { CommissionSchedule } = await import("@/models");
  const s = await CommissionSchedule.findById(scheduleId);
  if (!s || s.status !== "active") throw new CommissionError("Schedule not found.", 404);
  const d = s.deliveries.find((x: { sequence: number }) => x.sequence === sequence);
  if (!d) throw new CommissionError("Delivery not found.", 404);
  if (d.status !== "earned") throw new CommissionError("Only an earned delivery can be marked as paid.", 409);
  d.status = "paid";
  d.paidAt = new Date();
  d.paymentReference = paymentReference;
  await s.save();
  await writeAuditEvent({ action: "commission.delivery_paid", targetType: "commission_schedule", targetId: scheduleId, actorUserId, result: "success", metadata: { sequence, paymentReference } });
  await notifyMembers(String(s.intermediaryOrganizationId), s.reference, "Commission paid", `Delivery ${sequence} was paid by TT (reference ${paymentReference}).`, s.intermediaryKind);
  return s;
}

export async function cancelSchedule(scheduleId: string, reason: string, actorUserId: string) {
  await tryConnectMongo();
  const { CommissionSchedule } = await import("@/models");
  const s = await CommissionSchedule.findById(scheduleId);
  if (!s) throw new CommissionError("Schedule not found.", 404);
  if (s.deliveries.some((d: { status: string }) => d.status === "paid")) throw new CommissionError("A schedule with a paid delivery cannot be cancelled.", 409);
  s.status = "cancelled";
  s.notes = [s.notes, `Cancelled: ${reason}`].filter(Boolean).join("\n");
  await s.save();
  await writeAuditEvent({ action: "commission.schedule_cancelled", targetType: "commission_schedule", targetId: scheduleId, actorUserId, result: "success", metadata: { reason } });
  return s;
}

/** What an agent or broker may see of its own schedules. Nothing about suppliers or Finekarts costs. */
export function schedulePublicView(s: {
  _id: unknown; reference: string; contractReference?: string; commodity: string; totalMt: number; ratePerMt: number; currency: string; status: string;
  deliveries: { sequence: number; plannedMt: number; plannedDate?: Date; dischargedMt?: number; status: string; amount?: number; earnedAt?: Date; paidAt?: Date; paymentReference?: string }[];
}) {
  return {
    id: String(s._id),
    reference: s.reference,
    contractReference: s.contractReference ?? "",
    commodity: s.commodity,
    totalMt: s.totalMt,
    ratePerMt: s.ratePerMt,
    currency: s.currency,
    status: s.status,
    deliveries: s.deliveries.map((d) => ({
      sequence: d.sequence, plannedMt: d.plannedMt, plannedDate: d.plannedDate ?? null, dischargedMt: d.dischargedMt ?? null,
      status: d.status, amount: d.amount ?? null, earnedAt: d.earnedAt ?? null, paidAt: d.paidAt ?? null, paymentReference: d.paymentReference ?? "",
    })),
  };
}
