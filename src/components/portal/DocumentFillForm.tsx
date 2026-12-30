"use client";

import { useEffect, useMemo, useState } from "react";
import { renderTemplateRich } from "@/lib/contracts/template-merge";
import { richTextToHtml } from "@/lib/documents/rich-text";
import { LC_DEADLINE_DEFAULT_BUSINESS, LC_DEADLINE_HOURS } from "@/lib/contracts/psa-terms";

type Block = { type?: string; content: string; order: number };
type FormData = {
  templateMissing: boolean;
  documentType: string;
  side: string;
  loadedDefaults?: boolean;
  templateKey?: string;
  templateVersion?: number;
  blocks?: Block[];
  values?: Record<string, string>;
  labels?: Record<string, string>;
  documentId?: string;
};

/** Filled by the platform itself, never typed: shown in the preview but not offered as a box. */
const AUTOMATIC = new Set(["date", "transactionNumber", "buyerSignature", "finekartsAddress", "finekartsCourierAddress", "finekartsTelephone", "finekartsEmail", "finekartsAddressUpper", "finekartsEmailUpper"]);
/** Long, multi-line parts get a larger box. */
const LONG = new Set(["specificationBlock", "requiredDocuments", "lcDocuments", "confirmationInstructions"]);

const TOKEN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

function plain(text: string) {
  return text.replace(/\{\{[^}]*\}\}/g, "").replace(/\[\[[^\]]*\]\]/g, "").replace(/[*_#]|\[(center|left|right)\]/g, "").trim();
}

type Field = { key: string; label: string; context: string };

/** The red parts of the document in the order they appear, each with a few words before it so staff know where it sits. */
export function fieldsOf(blocks: Block[], labels: Record<string, string>): Field[] {
  const seen = new Set<string>();
  const out: Field[] = [];
  for (const b of [...blocks].sort((a, c) => a.order - c.order)) {
    for (const line of b.content.split(/\r?\n/)) {
      let m: RegExpExecArray | null;
      TOKEN.lastIndex = 0;
      while ((m = TOKEN.exec(line))) {
        const key = m[1];
        if (AUTOMATIC.has(key) || seen.has(key)) continue;
        seen.add(key);
        const before = plain(line.slice(0, m.index));
        out.push({
          key,
          label: labels[key] ?? key.replace(/([A-Z])/g, " $1").toUpperCase(),
          context: before.length > 60 ? "..." + before.slice(-60) : before,
        });
      }
    }
  }
  return out;
}

async function send(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Request failed.");
  return json;
}

/**
 * The document itself, inside the workflow step: the red parts as boxes to fill, the fixed text locked, and the whole document
 * as a live preview next to them. Generating names every red part still empty.
 */
export function DocumentFillForm({
  transactionId,
  documentType,
  title,
  onChanged,
}: {
  transactionId: string;
  documentType: string;
  title: string;
  onChanged: () => void;
}) {
  const [form, setForm] = useState<FormData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [allowBlank, setAllowBlank] = useState(false);
  const [lcHours, setLcHours] = useState(String(LC_DEADLINE_HOURS));
  const [lcBusiness, setLcBusiness] = useState(LC_DEADLINE_DEFAULT_BUSINESS);
  const [offerExtra, setOfferExtra] = useState({ currency: "USD", unit: "MT" });
  // Entries are kept in this browser while the form is being filled, so a refresh or a closed tab does not lose them.
  const draftKey = `finekarts-fill-draft:${transactionId}:${documentType}`;
  const [restored, setRestored] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/transactions/${transactionId}/document-form?type=${documentType}`, { credentials: "same-origin" })
      .then(async (r) => {
        const j = (await r.json()) as FormData & { error?: string };
        if (cancelled) return;
        if (!r.ok) setLoadError(j.error ?? "Could not open the document.");
        else setForm(j);
      })
      .catch(() => !cancelled && setLoadError("Could not open the document."));
    return () => {
      cancelled = true;
    };
  }, [transactionId, documentType]);

  useEffect(() => {
    if (!form || restored) return;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (raw) {
        const d = JSON.parse(raw) as { edits?: Record<string, string>; offerExtra?: { currency: string; unit: string }; lcHours?: string; lcBusiness?: boolean; savedAt?: string };
        if (d.edits && typeof d.edits === "object") setEdits(d.edits);
        if (d.offerExtra?.currency && d.offerExtra?.unit) setOfferExtra(d.offerExtra);
        if (typeof d.lcHours === "string") setLcHours(d.lcHours);
        if (typeof d.lcBusiness === "boolean") setLcBusiness(d.lcBusiness);
        if (d.savedAt) setSavedAt(d.savedAt);
      }
    } catch {
      /* unreadable saved entries are ignored */
    }
    setRestored(true);
  }, [form, restored, draftKey]);

  useEffect(() => {
    if (!restored) return;
    const t = window.setTimeout(() => {
      try {
        if (Object.keys(edits).length === 0) {
          window.localStorage.removeItem(draftKey);
          return;
        }
        const at = new Date().toISOString();
        window.localStorage.setItem(draftKey, JSON.stringify({ edits, offerExtra, lcHours, lcBusiness, savedAt: at }));
        setSavedAt(at);
      } catch {
        /* storage may be full or blocked: the form still works, it just does not keep the entries */
      }
    }, 600);
    return () => window.clearTimeout(t);
  }, [edits, offerExtra, lcHours, lcBusiness, restored, draftKey]);

  function clearSaved() {
    if (!window.confirm("Clear everything you typed in this form and start again from the standard text?")) return;
    try {
      window.localStorage.removeItem(draftKey);
    } catch {
      /* nothing to clear */
    }
    setEdits({});
    setOfferExtra({ currency: "USD", unit: "MT" });
    setSavedAt(null);
  }

  const fields = useMemo(() => (form?.blocks ? fieldsOf(form.blocks, form.labels ?? {}) : []), [form]);
  const values = useMemo(() => {
    const v: Record<string, string> = { ...(form?.values ?? {}) };
    for (const [k, x] of Object.entries(edits)) {
      if (x.trim()) v[k] = x;
      else delete v[k];
    }
    return v;
  }, [form, edits]);
  const missing = fields.filter((f) => !values[f.key]?.trim());
  const previewHtml = useMemo(() => (form?.blocks ? richTextToHtml(renderTemplateRich(form.blocks, values)) : ""), [form, values]);
  const isOffer = documentType === "sco" || documentType === "fco";

  async function generate() {
    setError(null);
    setMsg(null);
    if (missing.length && !allowBlank) {
      setError(`These red parts are still empty: ${missing.map((m) => m.label).join(", ")}. Fill them, or tick "Generate anyway" to leave them as blank lines.`);
      return;
    }
    setBusy(true);
    try {
      const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));
      if (isOffer) {
        const price = String(values.unitPrice ?? "").replace(/[, ]/g, "");
        if (!/^\d+(\.\d+)?$/.test(price)) throw new Error("Enter the unit price as a number, for example 950.00.");
        const details = Object.fromEntries(Object.entries(filled).filter(([k, v]) => !["product", "unitPrice", "quantity", "incoterm", "loadingPort", "destinationPort", "paymentTerms"].includes(k) && v.length <= 500));
        const j = await send(`/api/transactions/${transactionId}/offers`, {
          documentType,
          documentId: form?.documentId,
          productName: values.product ?? values.productLine ?? "",
          unitPrice: price,
          currency: offerExtra.currency.trim().toUpperCase(),
          quantity: values.quantity ?? "",
          quantityUnit: offerExtra.unit.trim() || "MT",
          incoterm: values.incoterm ?? "",
          loadingPort: values.loadingPort,
          destinationPort: values.destinationPort,
          paymentTerms: values.paymentTerms,
          details,
        });
        setMsg(`${title} v${j.version} created as a draft. Submit, approve and send it from the Documents tab.`);
      } else {
        let documentId = form?.documentId;
        if (!documentId) {
          const c = await send(`/api/transactions/${transactionId}/documents`, { documentType, title, buyerVisible: false });
          documentId = c.documentId as string;
        }
        const j = await send(`/api/transactions/${transactionId}/documents/${documentId}/generate`, {
          structuredData: { ...filled, documentType },
          isDraft: true,
          ...(documentType === "spa" || documentType === "proforma_invoice"
            ? { lcDeadlineHours: Math.max(1, Math.min(720, Math.round(Number(lcHours) || LC_DEADLINE_HOURS))), lcDeadlineBusinessHours: lcBusiness }
            : {}),
        });
        setMsg(`${title} v${j.version} generated as a draft PDF. Approve and send it from the Documents tab.`);
      }
      // The draft is now stored on the order, so the copy kept in this browser is no longer needed.
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        /* nothing to clear */
      }
      setSavedAt(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate the document.");
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <p className="text-sm text-red-700">{loadError}</p>;
  if (!form) return <p className="text-sm text-[var(--stone)]">Opening {title}...</p>;
  if (form.templateMissing || !form.blocks) {
    return <p className="text-sm text-red-700">There is no skeleton for {title} yet. Publish it under Admin &gt; Contract automation.</p>;
  }

  return (
    <div className="space-y-3 rounded-lg border border-[var(--line)] bg-[var(--mist)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-[var(--navy)]">{title}: fill the red parts</h4>
        <span className="text-xs text-[var(--stone)]">
          {missing.length === 0 ? "Every red part is filled." : `${missing.length} of ${fields.length} red parts still empty.`}
        </span>
      </div>
      {form.loadedDefaults ? <p className="text-xs text-[var(--stone)]">The standard skeleton was loaded because none was published yet.</p> : null}
      <p className="text-xs text-[var(--stone)]">
        {savedAt
          ? `What you type is saved automatically on this computer (last saved ${new Date(savedAt).toLocaleTimeString()}). It is cleared once you generate the document.`
          : "What you type is saved automatically on this computer, so a refresh does not lose it."}{" "}
        {savedAt ? (
          <button type="button" className="underline" onClick={clearSaved}>
            Clear my entries
          </button>
        ) : null}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          {isOffer ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-[var(--stone)]">Currency
                <input className="field mt-1" maxLength={3} value={offerExtra.currency} onChange={(e) => setOfferExtra({ ...offerExtra, currency: e.target.value })} />
              </label>
              <label className="text-xs text-[var(--stone)]">Quantity unit
                <input className="field mt-1" value={offerExtra.unit} onChange={(e) => setOfferExtra({ ...offerExtra, unit: e.target.value })} />
              </label>
            </div>
          ) : null}
          {documentType === "spa" || documentType === "proforma_invoice" ? (
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs text-[var(--stone)]">Hours for the buyer to open the LC
                <input className="field mt-1 w-24" inputMode="numeric" value={lcHours} onChange={(e) => setLcHours(e.target.value)} />
              </label>
              <label className="flex items-center gap-1 text-xs text-[var(--stone)]">
                <input type="checkbox" checked={lcBusiness} onChange={(e) => setLcBusiness(e.target.checked)} /> business hours
              </label>
            </div>
          ) : null}
          {fields.map((f) => {
            const v = edits[f.key] ?? form.values?.[f.key] ?? "";
            const long = LONG.has(f.key) || v.includes("\n");
            return (
              <label key={f.key} className="block text-xs">
                <span className="font-medium text-[#c00000]">{f.label}</span>
                {f.context ? <span className="ml-2 text-[var(--stone)]">{f.context}</span> : null}
                {long ? (
                  <textarea className="field mt-1 min-h-20 w-full" value={v} onChange={(e) => setEdits({ ...edits, [f.key]: e.target.value })} />
                ) : (
                  <input className="field mt-1 w-full" value={v} onChange={(e) => setEdits({ ...edits, [f.key]: e.target.value })} />
                )}
              </label>
            );
          })}
          <p className="text-xs text-[var(--stone)]">All the other text of the document is fixed and cannot be changed here. The date, order number and signature line are filled by the platform.</p>
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-[var(--navy)]">Preview of the whole document (red = still to fill)</p>
          <div
            className="max-h-[32rem] overflow-y-auto rounded border border-[var(--line)] bg-white p-4"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </div>
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {msg ? <p className="text-sm text-green-700">{msg}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary text-sm" disabled={busy} onClick={() => void generate()}>
          {busy ? "Generating..." : `Generate ${title} (draft PDF)`}
        </button>
        {missing.length ? (
          <label className="flex items-center gap-1 text-xs text-[var(--stone)]">
            <input type="checkbox" checked={allowBlank} onChange={(e) => setAllowBlank(e.target.checked)} /> Generate anyway, leaving the empty red parts as blank lines
          </label>
        ) : null}
      </div>
    </div>
  );
}
