import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { assertTransactionUnlocked } from "@/lib/transactions/step-service";
import {
  COST_LINE_CODES,
  DEFAULT_COST_PARAMS,
  autoSelection,
  computeCostSchedule,
  type CostLineInput,
  type CostParams,
} from "@/lib/transactions/cost-schedule";

export const runtime = "nodejs";

const putSchema = z.object({
  logisticsController: z.enum(["supplier", "own", "none"]),
  productPricePerMt: z.number().min(0).max(100_000_000).nullable().optional(),
  containers: z.number().min(0).max(10000),
  payloadPerContainer: z.number().min(0).max(100000),
  numberOfTransactions: z.number().int().min(1).max(1000),
  lines: z
    .array(
      z.object({
        code: z.string().refine((c) => COST_LINE_CODES.includes(c), "Unknown service line."),
        selected: z.boolean().optional(),
        unitFee: z.number().min(0).max(100_000_000).optional(),
        qty: z.number().min(0).max(1_000_000).optional(),
      }),
    )
    .max(100),
});

async function load(id: string) {
  const { Transaction, TransactionCostSchedule, CommercialTerms } = await import("@/models");
  const tx = await Transaction.findById(id).select("organizationId").lean();
  if (!tx) return null;
  const saved = await TransactionCostSchedule.findOne({ transactionId: id }).lean();
  // Before anything is saved, the price and the volume of the order start the schedule.
  let fromOrder: { productPricePerMt?: number; containers?: number } = {};
  if (!saved) {
    const terms = await CommercialTerms.findOne({ transactionId: id }).sort({ version: -1 }).lean();
    const price = terms?.unitPrice ? Number(String(terms.unitPrice)) : 0;
    const qty = terms?.quantity ? Number(String(terms.quantity)) : 0;
    fromOrder = {
      productPricePerMt: price > 0 ? price : undefined,
      containers: qty > 0 ? Math.ceil(qty / DEFAULT_COST_PARAMS.payloadPerContainer) : undefined,
    };
  }
  return { tx, saved, fromOrder };
}

type SavedSchedule = {
  logisticsController: "supplier" | "own" | "none";
  productPricePerMt?: number | null;
  containers: number;
  payloadPerContainer: number;
  numberOfTransactions: number;
  lines: CostLineInput[];
};

function view(saved: SavedSchedule | null, fromOrder: { productPricePerMt?: number; containers?: number } = {}) {
  const params: CostParams = saved
    ? {
        logisticsController: saved.logisticsController,
        containers: saved.containers,
        payloadPerContainer: saved.payloadPerContainer,
        numberOfTransactions: saved.numberOfTransactions,
        productPricePerMt: saved.productPricePerMt ?? undefined,
      }
    : { ...DEFAULT_COST_PARAMS, ...(fromOrder.productPricePerMt ? { productPricePerMt: fromOrder.productPricePerMt } : {}), ...(fromOrder.containers ? { containers: fromOrder.containers } : {}) };
  const inputs: CostLineInput[] = saved ? saved.lines : [];
  return { params, inputs, saved: Boolean(saved), auto: { supplier: autoSelection("supplier"), own: autoSelection("own") }, ...computeCostSchedule(params, inputs) };
}

/** CEO and General Manager only (admin access): the services this transaction uses and what they cost. Everyone else never sees it. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "admin:access" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id } = await params;
    const found = await load(id);
    if (!found) return NextResponse.json({ error: "Not found." }, { status: 404 });
    return NextResponse.json({ ...view(found.saved, found.fromOrder), fromOrder: Boolean(found.fromOrder.productPricePerMt) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "admin:access" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id } = await params;
    await assertTransactionUnlocked(id);
    const found = await load(id);
    if (!found) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const parsed = putSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 422 });

    const { TransactionCostSchedule } = await import("@/models");
    const { productPricePerMt, ...rest } = parsed.data;
    const hasPrice = typeof productPricePerMt === "number" && productPricePerMt > 0;
    const doc = await TransactionCostSchedule.findOneAndUpdate(
      { transactionId: id },
      {
        $set: {
          ...rest,
          ...(hasPrice ? { productPricePerMt } : {}),
          organizationId: found.tx.organizationId,
          updatedByUserId: auth.ctx.userId,
        },
        // An empty price clears it: the example rate shows again.
        ...(hasPrice ? {} : { $unset: { productPricePerMt: "" } }),
      },
      { upsert: true, new: true },
    ).lean();
    return NextResponse.json({ ok: true, ...view(doc) });
  } catch (error) {
    return handleApiError(error);
  }
}
