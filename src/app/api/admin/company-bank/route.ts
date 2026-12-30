import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { BANK_FIELDS, SWIFT_PATTERN } from "@/lib/company/bank-details";

export const runtime = "nodejs";

/** Finekarts' bank details for documents. Managers only (users:write); never part of the public site settings. */
export async function GET() {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    await tryConnectMongo();
    const { CompanyBankDetails } = await import("@/models");
    const doc = await CompanyBankDetails.findOne({ key: "default" }).lean();
    const values: Record<string, string> = {};
    for (const f of BANK_FIELDS) values[f.field] = (doc as Record<string, string> | null)?.[f.field] ?? "";
    return NextResponse.json({ values, updatedAt: (doc as { updatedAt?: Date } | null)?.updatedAt ?? null });
  } catch (error) {
    return handleApiError(error);
  }
}

const schema = z.object({
  bankName: z.string().trim().max(200),
  bankAddress: z.string().trim().max(300),
  swift: z.string().trim().max(11).refine((v) => v === "" || SWIFT_PATTERN.test(v), "The SWIFT code must be 8 or 11 letters and digits."),
  account: z.string().trim().max(80),
  officer: z.string().trim().max(120),
  contact: z.string().trim().max(200),
});

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Please check the bank details." }, { status: 422 });
    await tryConnectMongo();
    const { CompanyBankDetails } = await import("@/models");
    const before = (await CompanyBankDetails.findOne({ key: "default" }).lean()) as Record<string, string> | null;
    const changed = BANK_FIELDS.filter((f) => (before?.[f.field] ?? "") !== parsed.data[f.field]).map((f) => f.field);
    await CompanyBankDetails.findOneAndUpdate(
      { key: "default" },
      { $set: { ...parsed.data, updatedByUserId: auth.ctx.userId } },
      { upsert: true, returnDocument: "after" },
    );
    // Only the names of the changed fields are recorded, never the values.
    await writeAuditEvent({ action: "company_bank.updated", targetType: "company_bank", targetId: "default", actorUserId: auth.ctx.userId, result: "success", metadata: { changedFields: changed } });
    return NextResponse.json({ ok: true, changed });
  } catch (error) {
    return handleApiError(error);
  }
}
