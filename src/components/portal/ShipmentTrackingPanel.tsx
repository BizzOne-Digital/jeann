"use client";

import { useCallback, useEffect, useState } from "react";

type TrackingView = {
  provider: string;
  providers?: { terminal49: boolean; easypost: boolean };
  liveEnabled: boolean;
  trackingActive?: boolean;
  capabilities: { canRefresh: boolean; canManageTracking: boolean };
  references: Array<{
    id: string;
    provider: string;
    referenceType: string;
    trackingNumber: string;
    carrier?: string;
    lastSynchronizedAt?: string;
    shared?: boolean;
    hsCode?: string;
    hsCodeHistory?: Array<{ hsCode: string; changedAt: string }>;
    companyName?: string;
  }>;
  snapshot: {
    reference: string;
    status: string;
    carrier?: string;
    originPort?: string;
    destinationPort?: string;
    etd?: string;
    eta?: string;
    liveTracking: boolean;
    milestones: Array<{ key: string; label: string; occurredAt?: string; locationLabel?: string }>;
  } | null;
  events: Array<{
    id: string;
    eventType: string;
    eventLabel: string;
    eventTimestamp: string;
    location?: string;
    description: string;
    confidence: string;
    source: string;
  }>;
  disclaimer: string;
};

type Evidence = {
  intact: boolean;
  checks: Array<{
    id: string;
    checkedAt: string;
    checkedBy: string;
    trigger: string;
    trackingNumber?: string;
    hsCode?: string;
    status?: string;
    lastLocation?: string;
    lastEventAt?: string;
    eta?: string;
    eventCount: number;
    liveData: boolean;
    hash: string;
  }>;
};

export function ShipmentTrackingPanel({ lotId }: { lotId: string }) {
  const [data, setData] = useState<TrackingView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [switchFor, setSwitchFor] = useState<string | null>(null);
  const [hsFor, setHsFor] = useState<string | null>(null);
  const [hsValue, setHsValue] = useState("");
  const [sw, setSw] = useState({ trackingNumber: "", hsCode: "", reason: "" });
  const [form, setForm] = useState({
    integration: "terminal49" as "terminal49" | "easypost" | "manual",
    referenceType: "container",
    trackingNumber: "",
    scac: "",
    carrier: "USPS",
    hsCode: "",
    companyName: "",
  });

  const loadEvidence = useCallback(() => {
    return fetch(`/api/shipments/lots/${lotId}/tracking/evidence`)
      .then(async (res) => (res.ok ? setEvidence(await res.json()) : undefined))
      .catch(() => undefined);
  }, [lotId]);

  const load = useCallback(() => {
    setLoading(true);
    return fetch(`/api/shipments/lots/${lotId}/tracking`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Unable to load tracking");
        setData(json);
        setError(null);
        void loadEvidence();
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Error"))
      .finally(() => setLoading(false));
  }, [lotId, loadEvidence]);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/shipments/lots/${lotId}/tracking`)
      .then(async (res) => {
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(json.error ?? "Unable to load tracking");
        setData(json);
        setError(null);
        void fetch(`/api/shipments/lots/${lotId}/tracking/evidence`).then(async (r) => (r.ok && !cancelled ? setEvidence(await r.json()) : undefined)).catch(() => undefined);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lotId]);

  async function handleSync() {
    setSyncing(true);
    try {
      const res = await fetch(`/api/shipments/lots/${lotId}/tracking`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Sync failed");
      setData(json);
      void loadEvidence();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  const [evt, setEvt] = useState({
    eventType: "loaded",
    eventTimestamp: "",
    location: "",
    description: "",
    confidence: "estimated" as "confirmed" | "estimated",
  });

  async function handleAddEvent(e: React.FormEvent) {
    e.preventDefault();
    setSyncing(true);
    try {
      const res = await fetch(`/api/shipments/lots/${lotId}/tracking`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_event",
          ...evt,
          eventTimestamp: new Date(evt.eventTimestamp).toISOString(),
          location: evt.location.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not add milestone");
      setEvt((x) => ({ ...x, eventTimestamp: "", location: "", description: "" }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add milestone");
    } finally {
      setSyncing(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setSyncing(true);
    try {
      const res = await fetch(`/api/shipments/lots/${lotId}/tracking`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_reference",
          provider: form.integration,
          referenceType: form.integration === "easypost" ? "parcel" : form.referenceType,
          trackingNumber: form.trackingNumber.trim(),
          hsCode: form.hsCode.trim() || undefined,
          companyName: form.companyName.trim() || undefined,
          scac: form.integration === "terminal49" ? form.scac.trim() || undefined : undefined,
          carrier:
            form.integration === "easypost" || form.integration === "manual"
              ? form.carrier.trim() || undefined
              : form.scac.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not start tracking");
      setRegisterOpen(false);
      setForm({
        integration: "terminal49",
        referenceType: "container",
        trackingNumber: "",
        scac: "",
        carrier: "USPS",
        hsCode: "",
        companyName: "",
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start tracking");
    } finally {
      setSyncing(false);
    }
  }

  async function handleSwitch(e: React.FormEvent) {
    e.preventDefault();
    if (!switchFor) return;
    setSyncing(true);
    try {
      const res = await fetch(`/api/shipments/lots/${lotId}/tracking`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "replace_reference",
          referenceId: switchFor,
          trackingNumber: sw.trackingNumber.trim(),
          hsCode: sw.hsCode.trim() || undefined,
          reason: sw.reason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not switch the BL");
      setSwitchFor(null);
      setSw({ trackingNumber: "", hsCode: "", reason: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch the BL");
    } finally {
      setSyncing(false);
    }
  }

  async function handleHs(e: React.FormEvent) {
    e.preventDefault();
    if (!hsFor) return;
    setSyncing(true);
    try {
      const res = await fetch(`/api/shipments/lots/${lotId}/tracking`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_hs_code", referenceId: hsFor, hsCode: hsValue.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not change the HS code");
      setHsFor(null);
      setHsValue("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the HS code");
    } finally {
      setSyncing(false);
    }
  }

  if (loading && !data) {
    return <p className="text-sm text-[var(--stone)]">Loading shipment tracking…</p>;
  }
  if (error && !data) {
    return <p className="text-sm text-red-600">{error}</p>;
  }
  if (!data) return null;

  const snap = data.snapshot;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--navy)]">Live shipment tracking</h3>
          <p className="text-xs text-[var(--stone)]">
            {data.liveEnabled
              ? "Terminal49 (ocean) and EasyPost (parcel/courier) — same tracking view for buyer and Finekarts operations."
              : "Live carrier feed is not configured — showing recorded milestones only."}
          </p>
        </div>
        {data.capabilities.canRefresh && (
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="rounded bg-[var(--navy)] px-3 py-1.5 text-sm text-white disabled:opacity-60"
          >
            {syncing ? "Refreshing…" : "Refresh from carrier"}
          </button>
        )}
      </div>

      {data.trackingActive === false && (
        <p className="rounded border border-[var(--line)] bg-white p-3 text-sm text-[var(--stone)]">
          Tracking becomes active for this shipment when the Bill of Lading is issued by the supplier or the logistics company and uploaded with its number (Documents tab). Until then only recorded milestones appear here.
        </p>
      )}

      {data.capabilities.canManageTracking && (
        <div className="rounded border border-[var(--line)] bg-[var(--sand)]/30 p-3">
          {!registerOpen ? (
            <button
              type="button"
              className="text-sm font-medium text-[var(--navy)] underline"
              onClick={() => setRegisterOpen(true)}
            >
              Register tracking number (forwarder / Terminal49 / EasyPost)
            </button>
          ) : (
            <form onSubmit={handleRegister} className="grid gap-2 sm:grid-cols-2">
              <label className="text-sm sm:col-span-2">
                <span className="text-[var(--stone)]">Integration</span>
                <select
                  className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5"
                  value={form.integration}
                  onChange={(ev) =>
                    setForm((f) => ({
                      ...f,
                      integration: ev.target.value as "terminal49" | "easypost" | "manual",
                    }))
                  }
                >
                  <option value="terminal49">Terminal49 — ocean container / BOL</option>
                  <option value="easypost">EasyPost — parcel / courier</option>
                  <option value="manual">Manual — freight forwarder tracking number (no live feed)</option>
                </select>
              </label>
              {form.integration !== "easypost" && (
                <label className="text-sm sm:col-span-2">
                  <span className="text-[var(--stone)]">Reference type</span>
                  <select
                    className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5"
                    value={form.referenceType}
                    onChange={(ev) => setForm((f) => ({ ...f, referenceType: ev.target.value }))}
                  >
                    <option value="container">Container number</option>
                    <option value="booking_number">Booking number</option>
                    <option value="bill_of_lading">Bill of lading</option>
                    <option value="forwarder_tracking">Forwarder tracking number</option>
                  </select>
                </label>
              )}
              <label className="text-sm">
                <span className="text-[var(--stone)]">Tracking number</span>
                <input
                  required
                  className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5"
                  value={form.trackingNumber}
                  onChange={(ev) => setForm((f) => ({ ...f, trackingNumber: ev.target.value }))}
                />
              </label>
              {form.integration === "terminal49" ? (
                <label className="text-sm">
                  <span className="text-[var(--stone)]">Carrier SCAC (optional)</span>
                  <input
                    className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5"
                    value={form.scac}
                    onChange={(ev) => setForm((f) => ({ ...f, scac: ev.target.value }))}
                    placeholder="Auto-detect if empty"
                  />
                </label>
              ) : (
                <label className="text-sm">
                  <span className="text-[var(--stone)]">{form.integration === "manual" ? "Freight forwarder / carrier" : "Carrier (required)"}</span>
                  <input
                    required={form.integration === "easypost"}
                    className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5"
                    value={form.carrier}
                    onChange={(ev) => setForm((f) => ({ ...f, carrier: ev.target.value }))}
                    placeholder="USPS, UPS, FedEx, DHL…"
                  />
                </label>
              )}
              <label className="text-sm">
                <span className="text-[var(--stone)]">HS code on the Bill of Lading</span>
                <input
                  className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5"
                  value={form.hsCode}
                  onChange={(ev) => setForm((f) => ({ ...f, hsCode: ev.target.value }))}
                  placeholder="e.g. 1511.10"
                />
              </label>
              <label className="text-sm">
                <span className="text-[var(--stone)]">Company name on the Bill of Lading</span>
                <input
                  className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5"
                  value={form.companyName}
                  onChange={(ev) => setForm((f) => ({ ...f, companyName: ev.target.value }))}
                />
              </label>
              <div className="flex gap-2 sm:col-span-2">
                <button type="submit" disabled={syncing} className="rounded bg-[var(--navy)] px-3 py-1.5 text-sm text-white">
                  Start tracking
                </button>
                <button type="button" className="text-sm text-[var(--stone)]" onClick={() => setRegisterOpen(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {snap && snap.liveTracking && (
        <div className="rounded-lg border border-[var(--line)] bg-white p-4 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <div>
              <span className="font-semibold text-[var(--navy)]">{snap.reference}</span>
              {snap.carrier && <span className="text-[var(--stone)]"> · {snap.carrier}</span>}
            </div>
            <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">Live</span>
          </div>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-[var(--stone)]">Route</dt>
              <dd>{[snap.originPort, snap.destinationPort].filter(Boolean).join(" → ") || "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--stone)]">Status</dt>
              <dd className="capitalize">{snap.status.replace(/_/g, " ")}</dd>
            </div>
            <div>
              <dt className="text-[var(--stone)]">ETD</dt>
              <dd>{snap.etd ? new Date(snap.etd).toLocaleString() : "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--stone)]">ETA</dt>
              <dd>{snap.eta ? new Date(snap.eta).toLocaleString() : "—"}</dd>
            </div>
          </dl>
          {snap.milestones.length > 0 && (
            <ul className="mt-3 space-y-1 border-t border-[var(--line)] pt-3">
              {snap.milestones.map((m) => (
                <li key={m.key} className="flex justify-between gap-2">
                  <span>{m.label}</span>
                  <span className="text-[var(--stone)]">
                    {m.occurredAt ? new Date(m.occurredAt).toLocaleString() : "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {data.references.length > 0 && (
        <div className="text-sm">
          <h4 className="font-medium text-[var(--navy)] mb-1">Tracking references</h4>
          <ul className="rounded border border-[var(--line)] bg-white divide-y">
            {data.references.map((r) => (
              <li key={r.id} className="px-3 py-2 flex flex-wrap justify-between gap-2">
                <span>
                  {r.trackingNumber}{" "}
                  <span className="text-[var(--stone)]">({r.referenceType.replace(/_/g, " ")})</span>
                </span>
                <span className="text-xs text-[var(--stone)]">
                  {r.hsCode ? `HS ${r.hsCode} · ` : ""}
                  {r.provider}
                  {r.lastSynchronizedAt
                    ? ` · synced ${new Date(r.lastSynchronizedAt).toLocaleString()}`
                    : ""}
                </span>
                {r.hsCodeHistory && r.hsCodeHistory.length > 0 && (
                  <span className="basis-full text-xs text-[var(--stone)]">Earlier HS codes: {r.hsCodeHistory.map((h) => h.hsCode).join(", ")}. Tracking is not affected by the change.</span>
                )}
                {r.shared && (
                  <span className="basis-full text-xs text-[var(--stone)]">Registered on the other shipment of this same cargo. Tracking and evidence are shared.</span>
                )}
                {data.capabilities.canManageTracking && !r.shared && (
                  <span className="flex gap-3">
                    <button type="button" className="text-xs font-medium text-[var(--navy)] underline" onClick={() => { setHsFor(r.id); setHsValue(r.hsCode ?? ""); }}>
                      Change HS code
                    </button>
                    <button type="button" className="text-xs font-medium text-[var(--navy)] underline" onClick={() => setSwitchFor(r.id)}>
                      BL switched
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.capabilities.canManageTracking && hsFor && (
        <form onSubmit={handleHs} className="flex flex-wrap items-end gap-2 rounded border border-[var(--line)] bg-white p-3 text-sm">
          <label className="grow">
            <span className="text-[var(--stone)]">New HS code (the tracking number stays the same, so tracking continues)</span>
            <input required className="mt-1 w-full rounded border border-[var(--line)] px-2 py-1.5" value={hsValue} onChange={(ev) => setHsValue(ev.target.value)} />
          </label>
          <button type="submit" disabled={syncing} className="rounded bg-[var(--navy)] px-3 py-1.5 text-white">Save</button>
          <button type="button" className="text-[var(--stone)]" onClick={() => setHsFor(null)}>Cancel</button>
        </form>
      )}

      {data.capabilities.canManageTracking && switchFor && (
        <form onSubmit={handleSwitch} className="grid gap-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm sm:grid-cols-2">
          <h4 className="font-medium text-[var(--navy)] sm:col-span-2">The Bill of Lading was switched. The old number stays in the record as history.</h4>
          <input required className="rounded border border-[var(--line)] px-2 py-1.5" placeholder="New BL / tracking number" value={sw.trackingNumber} onChange={(ev) => setSw((x) => ({ ...x, trackingNumber: ev.target.value }))} />
          <input className="rounded border border-[var(--line)] px-2 py-1.5" placeholder="Updated HS code (if changed)" value={sw.hsCode} onChange={(ev) => setSw((x) => ({ ...x, hsCode: ev.target.value }))} />
          <input required className="rounded border border-[var(--line)] px-2 py-1.5 sm:col-span-2" placeholder="Reason (e.g. switched by the logistics company at sea)" value={sw.reason} onChange={(ev) => setSw((x) => ({ ...x, reason: ev.target.value }))} />
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={syncing} className="rounded bg-[var(--navy)] px-3 py-1.5 text-white">Save the new number</button>
            <button type="button" className="text-[var(--stone)]" onClick={() => setSwitchFor(null)}>Cancel</button>
          </div>
        </form>
      )}

      {data.capabilities.canManageTracking && (
        <form onSubmit={handleAddEvent} className="grid gap-2 rounded border border-[var(--line)] p-3 text-sm sm:grid-cols-2">
          <h4 className="font-medium text-[var(--navy)] sm:col-span-2">Add manual milestone (loading port to destination port)</h4>
          <select className="rounded border border-[var(--line)] px-2 py-1.5" value={evt.eventType} onChange={(ev) => setEvt((x) => ({ ...x, eventType: ev.target.value }))}>
            {["loaded", "departed", "transshipment", "arrived", "discharged", "customs_hold", "customs_released", "out_for_delivery", "delivered", "exception"].map((t) => (
              <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
            ))}
          </select>
          <input required type="datetime-local" className="rounded border border-[var(--line)] px-2 py-1.5" value={evt.eventTimestamp} onChange={(ev) => setEvt((x) => ({ ...x, eventTimestamp: ev.target.value }))} />
          <input className="rounded border border-[var(--line)] px-2 py-1.5" placeholder="Location (port / place)" value={evt.location} onChange={(ev) => setEvt((x) => ({ ...x, location: ev.target.value }))} />
          <select className="rounded border border-[var(--line)] px-2 py-1.5" value={evt.confidence} onChange={(ev) => setEvt((x) => ({ ...x, confidence: ev.target.value as "confirmed" | "estimated" }))}>
            <option value="estimated">Estimated (unverified or not yet happened)</option>
            <option value="confirmed">Confirmed (verified by document or forwarder)</option>
          </select>
          <input required className="rounded border border-[var(--line)] px-2 py-1.5 sm:col-span-2" placeholder="Description / source (e.g. forwarder update)" value={evt.description} onChange={(ev) => setEvt((x) => ({ ...x, description: ev.target.value }))} />
          <button type="submit" disabled={syncing} className="w-fit rounded bg-[var(--navy)] px-3 py-1.5 text-white">Add milestone</button>
        </form>
      )}

      <div>
        <h4 className="text-sm font-medium text-[var(--navy)] mb-2">Event timeline</h4>
        {data.events.length === 0 ? (
          <p className="text-sm text-[var(--stone)]">No tracking events yet. Events appear when the carrier reports milestones or webhooks are received.</p>
        ) : (
          <ul className="space-y-2">
            {data.events.map((e) => (
              <li key={e.id} className="rounded border border-[var(--line)] bg-white p-3 text-sm">
                <div className="font-medium">{e.eventLabel}</div>
                <div className="text-[var(--stone)]">
                  {new Date(e.eventTimestamp).toLocaleString()} ·{" "}
                  <span className={e.confidence === "confirmed" ? "text-emerald-700" : "text-amber-700"}>
                    {e.confidence === "confirmed" ? "Confirmed" : "Estimated"}
                  </span>
                  {e.source === "manual" ? " · manual entry" : ""}
                  {e.source === "terminal49"
                    ? " · Terminal49"
                    : e.source === "easypost"
                      ? " · EasyPost"
                      : ""}
                </div>
                <div>{e.description}</div>
                {e.location && <div className="text-[var(--stone)]">{e.location}</div>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-medium text-[var(--navy)]">Saved checks (evidence)</h4>
          {evidence ? (
            <span className={`rounded px-2 py-0.5 text-xs ${evidence.intact ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
              {evidence.intact ? "Record intact" : "Record has been altered"}
            </span>
          ) : null}
        </div>
        <p className="mb-2 text-xs text-[var(--stone)]">
          Every time the tracking is opened or refreshed, what it showed is saved here, with who checked and when. The buyer, the supplier and Finekarts read the same record, and it cannot be edited.
        </p>
        {!evidence || evidence.checks.length === 0 ? (
          <p className="text-sm text-[var(--stone)]">No checks saved yet.</p>
        ) : (
          <ul className="divide-y rounded border border-[var(--line)] bg-white text-sm">
            {[...evidence.checks].reverse().map((c) => (
              <li key={c.id} className="px-3 py-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">{new Date(c.checkedAt).toLocaleString()} · {c.checkedBy}</span>
                  <span className="text-xs text-[var(--stone)]">{c.trigger === "refresh" ? "Refreshed" : "Opened"} · {c.liveData ? "live carrier data" : "recorded milestones"}</span>
                </div>
                <div className="text-[var(--stone)]">
                  {[c.status ? c.status.replace(/_/g, " ") : undefined, c.lastLocation, c.trackingNumber, c.hsCode ? `HS ${c.hsCode}` : undefined, `${c.eventCount} event(s)`].filter(Boolean).join(" · ")}
                </div>
                <div className="font-mono text-[10px] text-[var(--stone)]">{c.hash.slice(0, 16)}</div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-[var(--stone)]">{data.disclaimer}</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
