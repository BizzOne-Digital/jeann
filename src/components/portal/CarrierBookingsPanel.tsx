"use client";

import { useCallback, useEffect, useState } from "react";

type Carrier = { key: string; name: string; status: string; accountOwner: string };
type Booking = { _id: string; carrierName: string; carrierKey: string; accountOwner: string; mode: string; reference: string; status: string; request: { origin: string; destination: string; containerType: string; containers: number } };
type Quote = { rates: { currency: string; amount: number; transitDays: number; simulated: boolean }[]; schedules: { vessel: string; voyage: string; departure: string; arrival: string }[] };

/** Staff: book a shipment with a logistics company, see rates and schedules, cancel. Staff only: never shown to buyers or suppliers. */
export function CarrierBookingsPanel({ transactionId }: { transactionId: string }) {
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [form, setForm] = useState({ carrierKey: "", accountOwner: "", origin: "", destination: "", containerType: "40HC", containers: 1, cargoDescription: "" });

  const base = `/api/transactions/${transactionId}/carrier-bookings`;
  const load = useCallback(async () => {
    const b = await fetch(base, { credentials: "same-origin" });
    if (b.ok) setBookings(((await b.json()) as { bookings: Booking[] }).bookings);
    const c = await fetch("/api/admin/carriers", { credentials: "same-origin" });
    if (c.ok) setCarriers(((await c.json()) as { carriers: Carrier[] }).carriers.filter((x) => x.status === "test"));
  }, [base]);

  useEffect(() => {
    void load();
  }, [load]);

  const request = { origin: form.origin, destination: form.destination, containerType: form.containerType, containers: Number(form.containers), cargoDescription: form.cargoDescription || undefined };

  async function send(payload: Record<string, unknown>) {
    setMessage(null);
    const res = await fetch(base, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const json = (await res.json()) as { error?: string } & Quote;
    if (!res.ok) setMessage(json.error ?? "Could not complete the request.");
    return res.ok ? json : null;
  }

  const ready = form.carrierKey && form.origin.trim().length > 1 && form.destination.trim().length > 1;

  return (
    <section className="space-y-4 rounded-lg border border-[var(--line)] bg-white p-5">
      <div>
        <h2 className="font-semibold text-[var(--navy)]">Book with a logistics company</h2>
        <p className="mt-1 text-xs text-[var(--stone)]">Staff only. Companies set to Test are simulated: no real booking is made. Set up companies in Admin &gt; Logistics companies.</p>
      </div>
      {message ? <p className="text-sm text-red-700">{message}</p> : null}
      {carriers.length === 0 ? <p className="text-sm text-[var(--stone)]">No company is set to Test yet.</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-[var(--stone)]">Company
          <select className="input mt-1 block w-full" value={form.carrierKey} onChange={(e) => setForm({ ...form, carrierKey: e.target.value })}>
            <option value="">Choose</option>
            {carriers.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-[var(--stone)]">Booked under
          <select className="input mt-1 block w-full" value={form.accountOwner} onChange={(e) => setForm({ ...form, accountOwner: e.target.value })}>
            <option value="">Company default</option>
            <option value="finekarts">Finekarts' carrier account</option>
            <option value="shipper">The shipper's own account</option>
          </select>
        </label>
        <label className="text-xs text-[var(--stone)]">From (port)
          <input className="input mt-1 block w-full" value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value })} />
        </label>
        <label className="text-xs text-[var(--stone)]">To (port)
          <input className="input mt-1 block w-full" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} />
        </label>
        <label className="text-xs text-[var(--stone)]">Container type
          <input className="input mt-1 block w-full" value={form.containerType} onChange={(e) => setForm({ ...form, containerType: e.target.value })} />
        </label>
        <label className="text-xs text-[var(--stone)]">Containers
          <input type="number" min={1} className="input mt-1 block w-full" value={form.containers} onChange={(e) => setForm({ ...form, containers: Number(e.target.value) })} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-secondary text-sm" disabled={!ready} onClick={async () => setQuote(await send({ action: "quote", carrierKey: form.carrierKey, request }))}>Get rates and schedules</button>
        <button type="button" className="btn btn-primary text-sm" disabled={!ready} onClick={async () => { if (await send({ action: "create", carrierKey: form.carrierKey, accountOwner: form.accountOwner || undefined, request })) await load(); }}>Create booking</button>
      </div>
      {quote ? (
        <div className="rounded border border-[var(--line)] p-3 text-xs">
          {quote.rates.map((r, i) => <p key={i}>Rate (simulated): {r.currency} {r.amount}, about {r.transitDays} days</p>)}
          {quote.schedules.map((s, i) => <p key={i}>{s.vessel} {s.voyage}: departs {s.departure.slice(0, 10)}, arrives {s.arrival.slice(0, 10)}</p>)}
        </div>
      ) : null}
      <ul className="divide-y divide-[var(--line)] text-sm">
        {bookings.map((b) => (
          <li key={b._id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <p className="font-medium text-[var(--navy)]">{b.carrierName} · {b.reference}</p>
              <p className="text-xs text-[var(--stone)]">{b.request.origin} to {b.request.destination}, {b.request.containers} x {b.request.containerType} · {b.status} · {b.mode === "test" ? "simulated" : b.mode} · under {b.accountOwner === "finekarts" ? "Finekarts' account" : "the shipper's account"}</p>
            </div>
            {b.status !== "CANCELLED" ? (
              <button type="button" className="btn btn-secondary text-xs" onClick={async () => {
                const note = window.prompt("Reason for cancelling this booking?");
                if (note && note.trim().length >= 3 && (await send({ action: "cancel", bookingId: b._id, note }))) await load();
              }}>Cancel booking</button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
