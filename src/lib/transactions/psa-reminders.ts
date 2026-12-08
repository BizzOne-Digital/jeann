import { Types } from "mongoose";
import { getEnv } from "@/lib/config/env";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { notifyAdmins, notifyUser } from "@/lib/notifications/service";

export const PSA_REMINDER_AFTER_HOURS = 24;
export const PSA_DEADLINE_HOURS = 48;
const HOUR = 60 * 60 * 1000;

/** The buyer asked for an amendment before signing: stop the clock until the amended PSA is sent. */
export async function pausePsaReminder(transactionId: string, now = new Date()) {
  await tryConnectMongo();
  const { PsaReminder } = await import("@/models");
  await PsaReminder.updateMany(
    { transactionId: new Types.ObjectId(transactionId), completedAt: { $exists: false }, pausedAt: { $exists: false } },
    { $set: { pausedAt: now } },
  );
}

/** Called when the PSA is sent to the buyer: the 24 hour reminder and the 48 hour deadline start here. */
export async function startPsaReminder(input: { documentId: string; transactionId: string; party?: "buyer" | "supplier"; issuedAt?: Date }) {
  await tryConnectMongo();
  const { PsaReminder } = await import("@/models");
  const issuedAt = input.issuedAt ?? new Date();
  // An amended PSA sent after a pause starts a fresh 48 hour window.
  await PsaReminder.updateOne(
    { documentId: new Types.ObjectId(input.documentId), pausedAt: { $exists: true } },
    {
      $set: {
        issuedAt,
        remindAt: new Date(issuedAt.getTime() + PSA_REMINDER_AFTER_HOURS * HOUR),
        dueAt: new Date(issuedAt.getTime() + PSA_DEADLINE_HOURS * HOUR),
      },
      $unset: { pausedAt: "", reminderSentAt: "", overdueNoticeSentAt: "", noRecipient: "", sentTo: "" },
    },
  );
  await PsaReminder.updateOne(
    { documentId: new Types.ObjectId(input.documentId) },
    {
      $setOnInsert: {
        transactionId: new Types.ObjectId(input.transactionId),
        documentId: new Types.ObjectId(input.documentId),
        issuedAt,
        party: input.party ?? "buyer",
        remindAt: new Date(issuedAt.getTime() + PSA_REMINDER_AFTER_HOURS * HOUR),
        dueAt: new Date(issuedAt.getTime() + PSA_DEADLINE_HOURS * HOUR),
      },
    },
    { upsert: true },
  );
}

/**
 * Who hears about it. If an agent holds the deal, only the agent: Finekarts does not contact the end buyer
 * unless the agent has given written permission. Otherwise the buyer's own users.
 */
async function recipientsFor(
  transactionId: Types.ObjectId,
  party: "buyer" | "supplier",
): Promise<{ via: "agent" | "buyer" | "supplier"; userIds: Types.ObjectId[] }> {
  const { Transaction, PurchaseRequest, AgentDeal, OrganizationMembership } = await import("@/models");
  const tx = await Transaction.findById(transactionId).select("organizationId").lean();
  if (party === "supplier") {
    const m = tx
      ? await OrganizationMembership.find({
          organizationId: tx.organizationId,
          status: "active",
          deletedAt: null,
          roles: { $in: ["supplier_org_admin", "supplier_member"] },
        })
          .select("userId")
          .lean()
      : [];
    return { via: "supplier", userIds: m.map((x) => x.userId) };
  }
  const request = await PurchaseRequest.findOne({ convertedTransactionId: transactionId, agentDealId: { $exists: true } })
    .select("agentDealId")
    .lean();
  if (request?.agentDealId) {
    const deal = await AgentDeal.findById(request.agentDealId).select("agentOrganizationId channel").lean();
    if (deal?.channel === "agent") {
      const m = await OrganizationMembership.find({
        organizationId: deal.agentOrganizationId,
        status: "active",
        deletedAt: null,
        roles: { $in: ["agent_org_admin", "agent_member"] },
      })
        .select("userId")
        .lean();
      return { via: "agent", userIds: m.map((x) => x.userId) };
    }
    // A broker is not the buyer's representative and the end buyer is not to be contacted directly.
    return { via: "buyer", userIds: [] };
  }
  const m = tx
    ? await OrganizationMembership.find({
        organizationId: tx.organizationId,
        status: "active",
        deletedAt: null,
        roles: { $in: ["buyer_org_admin", "buyer_member"] },
      })
        .select("userId")
        .lean()
    : [];
  return { via: "buyer", userIds: m.map((x) => x.userId) };
}

export async function runPsaReminders(now = new Date()) {
  await tryConnectMongo();
  const { PsaReminder, SignatureRecord, Transaction, User } = await import("@/models");
  const open = await PsaReminder.find({ completedAt: { $exists: false }, pausedAt: { $exists: false } }).lean();
  const result = { completed: 0, reminded: 0, overdue: 0, checked: open.length };
  const base = getEnv().APP_URL.replace(/\/$/, "");

  for (const r of open) {
    // Done as soon as the buyer's signed copy is in: no more reminders.
    if (await SignatureRecord.exists({ documentId: r.documentId })) {
      await PsaReminder.updateOne({ _id: r._id }, { $set: { completedAt: now } });
      result.completed++;
      continue;
    }
    const due = r.remindAt <= now && !r.reminderSentAt;
    const overdue = r.dueAt <= now && !r.overdueNoticeSentAt;
    if (!due && !overdue) continue;

    const tx = await Transaction.findById(r.transactionId).select("transactionNumber").lean();
    const order = tx?.transactionNumber ?? "your order";

    if (due) {
      const { via, userIds } = await recipientsFor(r.transactionId, r.party ?? "buyer");
      const users = userIds.length ? await User.find({ _id: { $in: userIds }, deletedAt: null, status: "active" }).lean() : [];
      const href = via === "agent" ? `/portal/agent/orders/${r.transactionId}` : `/workspace/transactions/${r.transactionId}`;
      const hoursLeft = Math.max(0, Math.round((r.dueAt.getTime() - now.getTime()) / HOUR));
      const who = (r.party ?? "buyer") === "supplier" ? "supplier" : "buyer";
      const deadline = r.dueAt.toUTCString().replace(" GMT", " UTC");
      for (const u of users) {
        await notifyUser({
          userId: u._id,
          type: "psa_return_reminder",
          title: `Order ${order}: PSA to be returned`,
          body: `The PSA must be returned signed and stamped, with the identification, by ${deadline} (${hoursLeft} hours left).`,
          href,
          email: {
            to: u.email,
            subject: `Reminder: PSA for order ${order} is due within ${hoursLeft} hours`,
            text: [
              `Hello ${u.name ?? ""},`.trim(),
              "",
              `The PSA for order ${order} has been issued and is still waiting for the ${who}'s signature and stamp together with the identification.`,
              `Deadline: ${deadline} (${hoursLeft} hours left, 48 hours from issue).`,
              "Please complete this step on time. A delay here holds up the whole order.",
              "",
              `${base}${href}`,
              "",
              "Finekarts Trade Desk",
            ].join("\n"),
          },
        });
      }
      await PsaReminder.updateOne(
        { _id: r._id },
        { $set: { reminderSentAt: now, sentTo: via, ...(users.length ? {} : { noRecipient: true }) } },
      );
      if (users.length === 0) {
        await notifyAdmins({
          type: "psa_reminder_no_recipient",
          title: `Order ${order}: PSA reminder had nobody to go to`,
          body: "Contact the buyer through the proper channel.",
          href: `/admin/transactions/${r.transactionId}`,
        });
      }
      result.reminded++;
    }

    if (overdue) {
      await notifyAdmins({
        type: "psa_return_overdue",
        title: `Order ${order}: PSA not returned within 48 hours`,
        body: `The ${r.party ?? "buyer"} has not completed the PSA step in time.`,
        href: `/admin/transactions/${r.transactionId}`,
      });
      await PsaReminder.updateOne({ _id: r._id }, { $set: { overdueNoticeSentAt: now } });
      result.overdue++;
    }
  }
  return result;
}
