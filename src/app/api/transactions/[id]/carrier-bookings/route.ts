import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, handleApiError } from "@/lib/api/require-api-auth";
import { CarrierError } from "@/lib/carriers/provider";
import { changeBooking, createBooking, listBookings, quoteAndSchedule } from "@/lib/carriers/service";
import { assertTransactionUnlocked } from "@/lib/transactions/step-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const details = z.object({
  origin: z.string().trim().min(2).max(120),
  destination: z.string().trim().min(2).max(120),
  containerType: z.string().trim().min(2).max(30),
  containers: z.number().int().min(1).max(500),
  cargoDescription: z.string().trim().max(300).optional(),
  readyDate: z.string().trim().max(40).optional(),
});

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), carrierKey: z.string().min(1).max(60), accountOwner: z.enum(["finekarts", "shipper"]).optional(), request: details }),
  z.object({ action: z.literal("update"), bookingId: z.string().min(1), request: details, note: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal("cancel"), bookingId: z.string().min(1), note: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("quote"), carrierKey: z.string().min(1).max(60), request: details }),
]);

/** Staff only. Supplier identity and Finekarts costs never leave this staff view. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "shipments:read" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id } = await params;
    return NextResponse.json({ bookings: await listBookings(id) });
  } catch (error) {
    if (error instanceof CarrierError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApiAuth({ permissions: "shipments:write" });
    if ("error" in auth) return auth.error;
    if (!auth.ctx.isInternal) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    const { id } = await params;
    const parsed = body.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Check the booking details: from, to, container type and number of containers." }, { status: 422 });
    const b = parsed.data;
    if (b.action === "quote") return NextResponse.json(await quoteAndSchedule(b.carrierKey, b.request));
    await assertTransactionUnlocked(id);
    if (b.action === "create") {
      const booking = await createBooking({ transactionId: id, carrierKey: b.carrierKey, accountOwner: b.accountOwner, request: b.request, actorUserId: auth.ctx.userId });
      return NextResponse.json({ ok: true, booking });
    }
    const booking = await changeBooking({
      transactionId: id,
      bookingId: b.bookingId,
      action: b.action,
      request: b.action === "update" ? b.request : undefined,
      note: b.note,
      actorUserId: auth.ctx.userId,
    });
    return NextResponse.json({ ok: true, booking });
  } catch (error) {
    if (error instanceof CarrierError) return NextResponse.json({ error: error.message }, { status: error.status });
    return handleApiError(error);
  }
}
