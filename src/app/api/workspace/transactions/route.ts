import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { WORKFLOW_STATUS_LABELS } from "@/lib/transactions/workflow";
import { hasAdminAccess } from "@/lib/auth/portal-access";
import { PROCUREMENT_STATUS_LABELS } from "@/lib/transactions/procurement-workflow";

export const runtime = "nodejs";

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Staff transaction records: search by order number, company name or member email, and filter by date. */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "transactions:read" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) {
      return NextResponse.json({ error: "Workspace access required." }, { status: 403 });
    }

    const { Transaction, Organization, User, OrganizationMembership } = await import("@/models");
    // The traceable order number (with the agent, broker and buyer digits) is for admin only.
    const isAdmin = await hasAdminAccess();
    const sp = request.nextUrl.searchParams;
    const filter: Record<string, unknown> = { deletedAt: null };

    const q = (sp.get("q") ?? "").trim().slice(0, 80);
    if (q) {
      const rx = { $regex: escapeRegex(q), $options: "i" };
      const orgs = await Organization.find({ legalName: rx }).select("_id").limit(200).lean();
      // Archived records are also found by the email address of anyone who belongs to the company
      // (removed members included, because the record must stay retrievable).
      const users = await User.find({ email: rx }).select("_id").limit(200).lean();
      const memberships = users.length
        ? await OrganizationMembership.find({ userId: { $in: users.map((u) => u._id) } })
            .select("organizationId")
            .limit(400)
            .lean()
        : [];
      filter.$or = [
        { transactionNumber: rx },
        { agentNumber: rx },
        ...(isAdmin ? [{ traceNumber: rx }] : []),
        { organizationId: { $in: [...orgs.map((o) => o._id), ...memberships.map((m) => m.organizationId)] } },
      ];
    }
    // Every order of one agent, by Agent ID.
    const agent = (sp.get("agent") ?? "").trim().toUpperCase().slice(0, 20);
    if (/^AG-\d{1,8}$/.test(agent)) filter.agentNumber = agent;
    const status = sp.get("status");
    if (status && ["draft", "active", "on_hold", "completed", "cancelled"].includes(status)) {
      filter.status = status;
    }
    if (sp.get("closed") === "1") filter.closedAt = { $ne: null };
    const range: Record<string, Date> = {};
    const from = sp.get("from");
    const to = sp.get("to");
    if (from && !Number.isNaN(Date.parse(from))) range.$gte = new Date(from);
    if (to && !Number.isNaN(Date.parse(to))) {
      const end = new Date(to);
      end.setUTCHours(23, 59, 59, 999);
      range.$lte = end;
    }
    if (Object.keys(range).length) filter.createdAt = range;

    const items = await Transaction.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    const orgIds = [...new Set(items.map((t) => String(t.organizationId)))];
    const orgs = await Organization.find({ _id: { $in: orgIds } }).select("legalName").lean();
    const orgName = new Map(orgs.map((o) => [String(o._id), o.legalName]));

    return NextResponse.json({
      items: items.map((t) => ({
        id: String(t._id),
        transactionNumber: t.transactionNumber,
        companyName: orgName.get(String(t.organizationId)) ?? "",
        agentNumber: t.agentNumber ?? null,
        traceNumber: isAdmin ? (t.traceNumber ?? null) : null,
        transactionType: t.transactionType,
        side: t.side,
        workflowStatus: t.workflowStatus,
        workflowLabel:
          t.transactionType === "supplier_purchase"
            ? (PROCUREMENT_STATUS_LABELS[t.workflowStatus] ?? t.workflowStatus)
            : (WORKFLOW_STATUS_LABELS[t.workflowStatus as keyof typeof WORKFLOW_STATUS_LABELS] ??
              t.workflowStatus),
        status: t.status,
        locked: t.status === "cancelled" || Boolean(t.closedAt),
        currentStepKey: t.currentStepKey,
        createdAt: t.createdAt,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
