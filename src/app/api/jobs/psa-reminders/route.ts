import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { runPsaReminders } from "@/lib/transactions/psa-reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Run by the scheduler (Vercel cron sends `Authorization: Bearer <CRON_SECRET>`). Not open to anyone else. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret ?? ""}`;
  const ok = Boolean(secret) && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await runPsaReminders()) });
}
