import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { writeAuditEvent } from "@/lib/audit/log";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { BANK_FIELDS, SWIFT_PATTERN } from "@/lib/company/bank-details";
import { COMPANY_FIELDS, ID_PATTERN } from "@/lib/company/company-details";

export const runtime = "nodejs";

const ALL = [...COMPANY_FIELDS.map((f) => f.field), ...BANK_FIELDS.map((f) => f.field)] as string[];

/** Finekarts' company and bank details for documents. Managers only (users:write); never part of the public site settings. */
export async function GET() {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    await tryConnectMongo();
    const { CompanyBankDetails } = await import("@/models");
    const doc = (await CompanyBankDetails.findOne({ key: "default" }).lean()) as Record<string, unknown> | null;
    const values: Record<string, string> = {};
    for (const f of ALL) values[f] = String(doc?.[f] ?? "");
    // What is used while a field is empty, so the screen can show it.
    const standard: Record<string, string> = {};
    for (const f of COMPANY_FIELDS) standard[f.field] = f.fallback;
    return NextResponse.json({ values, standard, updatedAt: (doc as { updatedAt?: Date } | null)?.updatedAt ?? null });
  } catch (error) {
    return handleApiError(error);
  }
}

const text = (max: number) => z.string().trim().max(max);
const idText = z.string().trim().max(40).refine((v) => ID_PATTERN.test(v), "Use letters, digits, spaces, dots, dashes or slashes only.");
const schema = z.object({
  bankName: text(200),
  bankAddress: text(300),
  swift: text(11).refine((v) => v === "" || SWIFT_PATTERN.test(v), "The SWIFT code must be 8 or 11 letters and digits."),
  account: text(80),
  officer: text(120),
  contact: text(200),
  address: text(300),
  courierAddress: text(300),
  telephone: text(40),
  email: text(120).refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email address."),
  signatoryName: text(120),
  signatoryTitle: text(120),
  corporationNumber: idText,
  businessNumber: idText,
  federalTaxId: idText,
});

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireApiAuth({ permissions: "users:write" });
    if ("error" in auth) return auth.error;
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Please check the details." }, { status: 422 });
    await tryConnectMongo();
    const { CompanyBankDetails } = await import("@/models");
    const before = (await CompanyBankDetails.findOne({ key: "default" }).lean()) as Record<string, string> | null;
    const data = parsed.data as Record<string, string>;
    const changed = ALL.filter((f) => (before?.[f] ?? "") !== data[f]);
    await CompanyBankDetails.findOneAndUpdate(
      { key: "default" },
      { $set: { ...data, updatedByUserId: auth.ctx.userId } },
      { upsert: true, returnDocument: "after" },
    );
    // Only the names of the changed fields are recorded, never the values.
    await writeAuditEvent({ action: "company_bank.updated", targetType: "company_bank", targetId: "default", actorUserId: auth.ctx.userId, result: "success", metadata: { changedFields: changed } });
    return NextResponse.json({ ok: true, changed });
  } catch (error) {
    return handleApiError(error);
  }
}
