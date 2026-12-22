import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { assignBankingAdviser } from "@/lib/banking/instrument-service";
import { writeAuditEvent } from "@/lib/audit/log";

export const runtime = "nodejs";

const assignSchema = z.object({
  transactionId: z.string().refine((v) => Types.ObjectId.isValid(v), "Invalid order."),
  adviserEmail: z.string().email(),
});

const removeSchema = z.object({
  transactionId: z.string().refine((v) => Types.ObjectId.isValid(v), "Invalid order."),
  adviserUserId: z.string().refine((v) => Types.ObjectId.isValid(v), "Invalid adviser."),
});

/** Finekarts staff only: banking advisers who can be assigned, and who is assigned to an order. */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "banking:review" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Finekarts staff only." }, { status: 403 });

    const { User, OrganizationMembership, BankingInstrument, BankingPartyAssignment } = await import("@/models");
    const memberships = await OrganizationMembership.find({ roles: "banking_advisor", status: "active" })
      .select("userId")
      .lean();
    const users = await User.find({ _id: { $in: memberships.map((m) => m.userId) } })
      .select("email firstName lastName")
      .lean();
    const advisers = users.map((u) => ({
      userId: String(u._id),
      email: u.email,
      name: [u.firstName, u.lastName].filter(Boolean).join(" "),
    }));

    const transactionId = request.nextUrl.searchParams.get("transactionId");
    let assigned: { userId: string; email: string }[] = [];
    let instrumentReady = false;
    if (transactionId && Types.ObjectId.isValid(transactionId)) {
      const instrument = await BankingInstrument.findOne({ transactionId }).select("_id").lean();
      instrumentReady = Boolean(instrument);
      if (instrument) {
        const rows = await BankingPartyAssignment.find({
          bankingInstrumentId: instrument._id,
          bankingRole: "external_banking_adviser",
          active: true,
        }).lean();
        assigned = rows.map((r) => ({
          userId: String(r.userId),
          email: advisers.find((a) => a.userId === String(r.userId))?.email ?? "",
        }));
      }
    }
    return NextResponse.json({ advisers, assigned, instrumentReady });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Give a banking adviser access to the released documents of one order. */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "banking:review" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Finekarts staff only." }, { status: 403 });
    const body = assignSchema.parse(await request.json());

    const { User, OrganizationMembership, BankingInstrument } = await import("@/models");
    const instrument = await BankingInstrument.findOne({ transactionId: body.transactionId }).select("_id").lean();
    if (!instrument) {
      return NextResponse.json(
        { error: "This order has no banking instrument yet. Select the instrument in the Banking step first." },
        { status: 409 },
      );
    }
    const user = await User.findOne({ email: body.adviserEmail.toLowerCase().trim() }).select("_id").lean();
    const isAdviser = user
      ? await OrganizationMembership.exists({ userId: user._id, roles: "banking_advisor", status: "active" })
      : null;
    if (!user || !isAdviser) {
      return NextResponse.json({ error: "No active banking adviser account with that email." }, { status: 404 });
    }
    await assignBankingAdviser({
      instrumentId: String(instrument._id),
      adviserUserId: String(user._id),
      actorUserId: auth.ctx.userId,
      permissions: auth.ctx.permissions,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Take a banking adviser's access to an order away. */
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "banking:review" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Finekarts staff only." }, { status: 403 });
    const body = removeSchema.parse(await request.json());

    const { BankingInstrument, BankingPartyAssignment } = await import("@/models");
    const instrument = await BankingInstrument.findOne({ transactionId: body.transactionId }).select("_id").lean();
    if (!instrument) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const res = await BankingPartyAssignment.updateMany(
      {
        bankingInstrumentId: instrument._id,
        userId: new Types.ObjectId(body.adviserUserId),
        bankingRole: "external_banking_adviser",
        active: true,
      },
      { $set: { active: false } },
    );
    await writeAuditEvent({
      action: "banking.adviser_removed",
      targetType: "banking_instrument",
      targetId: String(instrument._id),
      actorUserId: auth.ctx.userId,
      result: "success",
      metadata: { adviserUserId: body.adviserUserId },
    });
    return NextResponse.json({ ok: true, removed: res.modifiedCount });
  } catch (error) {
    return handleApiError(error);
  }
}
