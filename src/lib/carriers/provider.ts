/**
 * The one interface every logistics company is reached through. A real company gets its own implementation of this
 * (for example a DCSA Booking API client for MSC) when its access is granted; nothing else in the platform changes.
 */
export type BookingRequest = {
  origin: string;
  destination: string;
  containerType: string;
  containers: number;
  cargoDescription?: string;
  readyDate?: string;
};

export type BookingResult = { reference: string; status: "REQUESTED" | "CONFIRMED" | "UPDATED" | "CANCELLED" };
export type RateQuote = { carrierKey: string; currency: string; amount: number; transitDays: number; validUntil: string; simulated: boolean };
export type ScheduleLeg = { vessel: string; voyage: string; departure: string; arrival: string; simulated: boolean };
export type TrackingEvent = { at: string; status: string; location: string; simulated: boolean };

export interface CarrierProvider {
  readonly mode: "test" | "sandbox" | "live";
  createBooking(req: BookingRequest): Promise<BookingResult>;
  updateBooking(reference: string, req: BookingRequest): Promise<BookingResult>;
  cancelBooking(reference: string): Promise<BookingResult>;
  quoteRates(req: BookingRequest): Promise<RateQuote[]>;
  schedules(origin: string, destination: string): Promise<ScheduleLeg[]>;
  track(reference: string): Promise<TrackingEvent[]>;
}

export class CarrierError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}
