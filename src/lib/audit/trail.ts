import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { AUDIT_SCHEMA_VERSION, calculateEventHash, verifyChain, type HashableEvent } from "@/lib/audit/chain";
import { eventTypeOf } from "@/lib/audit/vocabulary";

export type TrailFilters = { action?: string; module?: string; stage?: string; actorUserId?: string; dateFrom?: string; dateTo?: string; result?: string };

/** An order given as its internal id or as its order number. */
export async function resolveMasterId(ref: string): Promise<{ masterTransactionId: string; transactionId: string } | null> {
  await tryConnectMongo();
  const { Transaction } = await import("@/models");
  const tx = Types.ObjectId.isValid(ref) && /^[a-f0-9]{24}$/i.test(ref)
    ? await Transaction.findById(ref).select("transactionNumber").lean()
    : await Transaction.findOne({ transactionNumber: ref }).select("transactionNumber").lean();
  return tx?.transactionNumber ? { masterTransactionId: tx.transactionNumber, transactionId: String(tx._id) } : null;
}

function filterOf(master: string, f: TrailFilters) {
  const q: Record<string, unknown> = { masterTransactionId: master };
  if (f.action) q.action = f.action;
  if (f.module) q.module = f.module.toUpperCase();
  if (f.stage) q.stage = f.stage;
  if (f.result === "success" || f.result === "failure") q.result = f.result;
  if (f.actorUserId && Types.ObjectId.isValid(f.actorUserId)) q.actorUserId = new Types.ObjectId(f.actorUserId);
  const range: Record<string, Date> = {};
  if (f.dateFrom && !Number.isNaN(Date.parse(f.dateFrom))) range.$gte = new Date(f.dateFrom);
  if (f.dateTo && !Number.isNaN(Date.parse(f.dateTo))) range.$lte = new Date(f.dateTo);
  if (Object.keys(range).length) q.createdAt = range;
  return q;
}

/** One page of an order's events (oldest first). Pages are numbered from 1. */
export async function trailPage(master: string, filters: TrailFilters, page: number, pageSize: number) {
  await tryConnectMongo();
  const { AuditEvent } = await import("@/models");
  const q = filterOf(master, filters);
  const total = await AuditEvent.countDocuments(q);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), totalPages);
  const items = await AuditEvent.find(q).sort({ sequence: 1 }).skip((current - 1) * pageSize).limit(pageSize).lean();
  return { items, total, page: current, pageSize, totalPages };
}

export async function verifyTransactionTrail(master: string) {
  await tryConnectMongo();
  const { AuditEvent } = await import("@/models");
  const events = await AuditEvent.find({ masterTransactionId: master }).sort({ sequence: 1, createdAt: 1 }).lean();
  const result = verifyChain(events.map((e) => ({ ...e, eventId: String(e._id), occurredAt: e.createdAt, masterTransactionId: master, sequence: e.sequence ?? 0 }) as HashableEvent & { eventHash?: string | null }));
  return { masterTransactionId: master, ...result, verifiedAt: new Date().toISOString() };
}

const COLUMNS = ["sequence", "occurredAt", "masterTransactionId", "actorName", "actorRole", "actorUserId", "eventType", "action", "module", "stage", "targetType", "targetId", "result", "failureReason", "reason", "before", "after", "details", "previousEventHash", "eventHash"] as const;

function cell(v: unknown): string {
  let s = v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  // A spreadsheet must never run a cell as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const latin = (t: string) => t.replace(/[^\x20-\x7e\u00a0-\u00ff]/g, "?");

type PdfRow = { sequence?: number; occurredAt?: string; actorName?: string; actorRole?: string; eventType?: string; action: string; module?: string; result?: string; reason?: string; failureReason?: string; targetType?: string; eventHash?: string };

/** A readable history of the order: one block per event, oldest first, with the hash of the last event at the end. */
async function trailPdf(master: string, rows: PdfRow[], filters: TrailFilters): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 842, H = 595, M = 36;
  const fit = (t: string, size: number, max: number) => {
    let x = latin(t);
    while (x.length > 1 && font.widthOfTextAtSize(x, size) > max) x = x.slice(0, -2);
    return x;
  };
  const cols = [
    { h: "#", x: M, w: 28 },
    { h: "Date and time (UTC)", x: M + 28, w: 110 },
    { h: "Who", x: M + 138, w: 150 },
    { h: "Action", x: M + 288, w: 250 },
    { h: "Module", x: M + 538, w: 90 },
    { h: "Result", x: M + 628, w: 60 },
  ];
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const head = () => {
    page.drawText(latin(`Audit trail - ${master}`), { x: M, y, size: 14, font: bold });
    y -= 16;
    const flt = Object.entries(filters).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(", ");
    page.drawText(latin(`Generated ${new Date().toISOString().slice(0, 19).replace("T", " ")} UTC - ${rows.length} event(s)${flt ? " - filters: " + flt : ""}`), { x: M, y, size: 8, font });
    y -= 16;
    for (const c of cols) page.drawText(c.h, { x: c.x, y, size: 8, font: bold });
    y -= 4;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rgb(0.5, 0.5, 0.5) });
    y -= 11;
  };
  head();
  for (const r of rows) {
    if (y < M + 40) { page = pdf.addPage([W, H]); y = H - M; head(); }
    const who = (r.actorName ?? "System") + (r.actorRole ? ` (${r.actorRole.replace(/_/g, " ")})` : "");
    const cells = [String(r.sequence ?? ""), (r.occurredAt ?? "").slice(0, 19).replace("T", " "), who, r.eventType ?? r.action, r.module ?? "", r.result ?? ""];
    cols.forEach((c, i) => page.drawText(fit(cells[i], 8, c.w - 4), { x: c.x, y, size: 8, font }));
    y -= 10;
    const extra = [r.reason ? `Reason: ${r.reason}` : "", r.failureReason ? `Failure: ${r.failureReason}` : "", r.targetType ? `Target: ${r.targetType}` : "", r.eventHash ? `Hash: ${r.eventHash.slice(0, 24)}...` : ""].filter(Boolean).join("   ");
    if (extra) { page.drawText(fit(extra, 7, W - 2 * M - 28), { x: M + 28, y, size: 7, font, color: rgb(0.35, 0.35, 0.35) }); y -= 10; }
    y -= 3;
  }
  const lastHash = rows[rows.length - 1]?.eventHash;
  if (y < M + 30) { page = pdf.addPage([W, H]); y = H - M; }
  page.drawText(latin(lastHash ? `Hash of the last event: ${lastHash}` : "No events."), { x: M, y: y - 8, size: 7, font });
  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - M - 50, y: 18, size: 7, font }));
  return Buffer.from(await pdf.save());
}

export async function exportTrail(master: string, filters: TrailFilters, format: "csv" | "json" | "pdf"): Promise<{ body: string | Buffer; rows: number; sha256: string }> {
  await tryConnectMongo();
  const { AuditEvent } = await import("@/models");
  const events = await AuditEvent.find(filterOf(master, filters)).sort({ sequence: 1 }).lean();
  const rows = events.map((e) => ({
    sequence: e.sequence,
    occurredAt: e.createdAt?.toISOString(),
    masterTransactionId: e.masterTransactionId,
    actorName: e.actorName,
    actorRole: e.actorRole,
    actorUserId: e.actorUserId ? String(e.actorUserId) : "",
    eventType: eventTypeOf(e.action, e.metadata as Record<string, unknown> | undefined),
    action: e.action,
    module: e.module,
    stage: e.stage,
    targetType: e.targetType,
    targetId: e.targetId ? String(e.targetId) : "",
    result: e.result,
    failureReason: e.failureReason,
    reason: e.reason,
    before: e.before,
    after: e.after,
    details: e.metadata,
    previousEventHash: e.previousEventHash,
    eventHash: e.eventHash,
  }));
  if (format === "pdf") {
    const pdfBody = await trailPdf(master, rows as unknown as PdfRow[], filters);
    return { body: pdfBody, rows: rows.length, sha256: createHash("sha256").update(pdfBody).digest("hex") };
  }
  const body = format === "json"
    ? JSON.stringify({ masterTransactionId: master, generatedAt: new Date().toISOString(), schemaVersion: AUDIT_SCHEMA_VERSION, events: rows }, null, 2)
    : [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => cell((r as Record<string, unknown>)[c])).join(","))].join("\r\n");
  return { body, rows: rows.length, sha256: createHash("sha256").update(body).digest("hex") };
}

/**
 * One-time migration for events written before the chain existed: puts them in order (oldest first) at the end of
 * their order's chain. It writes through the raw collection because the model refuses every update. Safe to run again.
 */
export async function backfillAuditChains(limit = 5000) {
  await tryConnectMongo();
  const { AuditEvent, Transaction, Document } = await import("@/models");
  // Only events that can belong to an order (login, registration and similar have none and stay outside the chains).
  const loose = await AuditEvent.find({ masterTransactionId: { $exists: false }, $or: [{ "metadata.transactionId": { $type: "string" } }, { targetType: { $in: ["transaction", "document"] } }] }).sort({ createdAt: 1, _id: 1 }).limit(limit).lean();
  const docTx = new Map<string, string | null>();
  const txNum = new Map<string, { number: string; stage?: string } | null>();
  const byMaster = new Map<string, typeof loose>();
  for (const e of loose) {
    let txId: string | null = null;
    const m = (e.metadata as { transactionId?: unknown } | undefined)?.transactionId;
    if (typeof m === "string" && /^[a-f0-9]{24}$/i.test(m)) txId = m;
    else if (e.targetType === "transaction" && e.targetId) txId = String(e.targetId);
    else if (e.targetType === "document" && e.targetId) {
      const k = String(e.targetId);
      if (!docTx.has(k)) docTx.set(k, (await Document.findById(k).select("transactionId").lean())?.transactionId?.toString() ?? null);
      txId = docTx.get(k) ?? null;
    }
    if (!txId) continue;
    if (!txNum.has(txId)) {
      const t = await Transaction.findById(txId).select("transactionNumber currentStepKey").lean();
      txNum.set(txId, t?.transactionNumber ? { number: t.transactionNumber, stage: t.currentStepKey ?? undefined } : null);
    }
    const t = txNum.get(txId);
    if (!t) continue;
    const list = byMaster.get(t.number) ?? [];
    list.push({ ...e, stage: t.stage } as never);
    byMaster.set(t.number, list);
  }
  let updated = 0;
  for (const [master, list] of byMaster) {
    const last = await AuditEvent.findOne({ masterTransactionId: master }).sort({ sequence: -1 }).select("sequence eventHash").lean();
    let seq = last?.sequence ?? 0;
    let prev = last?.eventHash;
    for (const e of list) {
      seq += 1;
      const module = String(e.action).split(/[._]/)[0].toUpperCase();
      const stage = (e as { stage?: string }).stage;
      const eventHash = calculateEventHash({ ...e, eventId: String(e._id), occurredAt: e.createdAt, masterTransactionId: master, sequence: seq, module, stage, previousEventHash: prev, schemaVersion: AUDIT_SCHEMA_VERSION } as never);
      await AuditEvent.collection.updateOne({ _id: e._id }, { $set: { masterTransactionId: master, sequence: seq, module, stage, previousEventHash: prev, eventHash, schemaVersion: AUDIT_SCHEMA_VERSION } });
      prev = eventHash;
      updated += 1;
    }
  }
  return { scanned: loose.length, chained: updated, notLinkedToAnOrder: loose.length - updated };
}

/**
 * Checks every order's chain. The result is written to the audit log outside the order chains (a separate system
 * record), and managers are alerted when anything does not match.
 */
export async function runIntegrityJob() {
  await tryConnectMongo();
  const { AuditEvent } = await import("@/models");
  const masters: string[] = await AuditEvent.distinct("masterTransactionId", { masterTransactionId: { $type: "string" } });
  let events = 0;
  const failed: { masterTransactionId: string; problems: number }[] = [];
  for (const m of masters) {
    const r = await verifyTransactionTrail(m);
    events += r.checked;
    if (!r.ok) failed.push({ masterTransactionId: m, problems: r.problems.length });
  }
  const { writeAuditEvent } = await import("@/lib/audit/log");
  await writeAuditEvent({
    action: "audit.integrity_job_completed",
    targetType: "audit",
    result: failed.length ? "failure" : "success",
    failureReason: failed.length ? `${failed.length} order(s) failed the check` : undefined,
    metadata: { orders: masters.length, events, failed: failed.slice(0, 50) },
  });
  if (failed.length) {
    const { notifyAdmins } = await import("@/lib/notifications/service");
    await notifyAdmins({
      type: "audit_integrity_failed",
      title: `Audit trail check failed for ${failed.length} order(s)`,
      body: failed.slice(0, 10).map((f) => f.masterTransactionId).join(", "),
      href: "/workspace/transactions",
    });
  }
  return { orders: masters.length, events, failed };
}
