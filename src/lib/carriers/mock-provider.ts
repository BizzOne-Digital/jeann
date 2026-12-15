import { randomBytes } from "crypto";
import type { BookingRequest, BookingResult, CarrierProvider, RateQuote, ScheduleLeg, TrackingEvent } from "./provider";

/** A simulated carrier for testing the full flow. Nothing is sent to any real company. Every result says "simulated". */
export function createMockProvider(carrierKey: string): CarrierProvider {
  const day = 24 * 3600 * 1000;
  return {
    mode: "test",
    async createBooking(): Promise<BookingResult> {
      return { reference: `TEST-${carrierKey.toUpperCase().slice(0, 4)}-${randomBytes(4).toString("hex").toUpperCase()}`, status: "CONFIRMED" };
    },
    async updateBooking(reference: string, _req: BookingRequest): Promise<BookingResult> {
      return { reference, status: "UPDATED" };
    },
    async cancelBooking(reference: string): Promise<BookingResult> {
      return { reference, status: "CANCELLED" };
    },
    async quoteRates(req: BookingRequest): Promise<RateQuote[]> {
      return [{ carrierKey, currency: "USD", amount: 1800 * Math.max(1, req.containers), transitDays: 28, validUntil: new Date(Date.now() + 14 * day).toISOString(), simulated: true }];
    },
    async schedules(): Promise<ScheduleLeg[]> {
      const now = Date.now();
      return [
        { vessel: "TEST VESSEL A", voyage: "001E", departure: new Date(now + 7 * day).toISOString(), arrival: new Date(now + 35 * day).toISOString(), simulated: true },
        { vessel: "TEST VESSEL B", voyage: "002E", departure: new Date(now + 14 * day).toISOString(), arrival: new Date(now + 42 * day).toISOString(), simulated: true },
      ];
    },
    async track(): Promise<TrackingEvent[]> {
      return [{ at: new Date().toISOString(), status: "Booking confirmed (simulated)", location: "-", simulated: true }];
    },
  };
}
