/**
 * The controlled event names of the audit trail specification. Every event is shown and exported under one of
 * these names. The platform's own action codes (for example "document.uploaded") map to them; an action with no clear
 * match is shown as ACTIVITY_RECORDED rather than being given a name that does not fit.
 */
export const AUDIT_EVENT_VOCABULARY = [
  "TRANSACTION_CREATED", "TRANSACTION_STAGE_CHANGED", "TRANSACTION_STATUS_CHANGED", "TRANSACTION_CANCELLED", "TRANSACTION_REOPENED", "TRANSACTION_CLOSED",
  "COMPANY_PROFILE_LINKED", "KYC_REVIEW_STARTED", "KYC_CHECK_COMPLETED", "SANCTIONS_CHECK_COMPLETED", "SIGNATORY_AUTHORITY_VERIFIED", "SUPPLIER_AUTHORITY_VERIFIED", "DUE_DILIGENCE_APPROVED", "DUE_DILIGENCE_REJECTED",
  "DOCUMENT_UPLOADED", "DOCUMENT_REVIEW_STARTED", "DOCUMENT_SOURCE_VERIFIED", "DOCUMENT_REJECTED", "DOCUMENT_EXPIRED", "DOCUMENT_SUPERSEDED", "DOCUMENT_DOWNLOADED",
  "OFFER_CREATED", "OFFER_VERSION_CREATED", "OFFER_APPROVED", "CONTRACT_GENERATED", "CONTRACT_SIGNED", "CONTRACT_AMENDED",
  "PAYMENT_INSTRUCTION_RECORDED", "BANK_DOCUMENT_RECEIVED", "BANK_DOCUMENT_VERIFIED", "PAYMENT_STATUS_CHANGED", "PAYMENT_CONFIRMED", "COMMISSION_CALCULATION_APPROVED", "COMMISSION_PAYMENT_CONFIRMED",
  "INSPECTION_REQUESTED", "INSPECTION_SCHEDULED", "INSPECTION_REPORT_RECEIVED", "INSPECTION_REPORT_VERIFIED", "QUALITY_RESULT_RECORDED", "LOGISTICS_DOCUMENT_RECEIVED", "SHIPMENT_STATUS_CHANGED", "DELIVERY_CONFIRMED",
  "DISCREPANCY_OPENED", "DISCREPANCY_EVIDENCE_ADDED", "DISCREPANCY_RESOLVED", "CLAIM_OPENED", "CLAIM_RESOLVED", "WAIVER_APPROVED", "LEGAL_NOTICE_RECEIVED",
  "ACCESS_GRANTED", "ACCESS_REVOKED", "SENSITIVE_RECORD_VIEWED", "EXPORT_GENERATED", "AUDIT_INTEGRITY_CHECK_COMPLETED",
  "CORRECTION_RECORDED",
] as const;

export type AuditEventType = (typeof AUDIT_EVENT_VOCABULARY)[number] | "ACTIVITY_RECORDED";

const MAP: Record<string, (typeof AUDIT_EVENT_VOCABULARY)[number]> = {
  "buyer_request.convert": "TRANSACTION_CREATED",
  "procurement.created": "TRANSACTION_CREATED",
  "workflow.step_advanced": "TRANSACTION_STAGE_CHANGED",
  "workflow.step_override": "TRANSACTION_STAGE_CHANGED",
  "workflow.step_skipped": "TRANSACTION_STAGE_CHANGED",
  "workflow.step_completed_by_staff": "TRANSACTION_STAGE_CHANGED",
  "transaction.offer_skipped": "TRANSACTION_STAGE_CHANGED",
  "procurement.offer_skipped": "TRANSACTION_STAGE_CHANGED",
  "transaction.status_transition": "TRANSACTION_STATUS_CHANGED",
  "procurement.status_transition": "TRANSACTION_STATUS_CHANGED",
  "transaction.closed": "TRANSACTION_CLOSED",
  "document.uploaded": "DOCUMENT_UPLOADED",
  "file.upload": "DOCUMENT_UPLOADED",
  "shipping_document.uploaded": "DOCUMENT_UPLOADED",
  "payment.evidence_uploaded": "DOCUMENT_UPLOADED",
  "file.download": "DOCUMENT_DOWNLOADED",
  "file.download_by_end_buyer_link": "DOCUMENT_DOWNLOADED",
  "offer.revision_created": "OFFER_VERSION_CREATED",
  "document.signed_by_end_buyer_link": "CONTRACT_SIGNED",
  "inspection.requested": "INSPECTION_REQUESTED",
  "inspection_request.created": "INSPECTION_REQUESTED",
  "inspection.report_uploaded": "INSPECTION_REPORT_RECEIVED",
  "inspection.reviewed": "INSPECTION_REPORT_VERIFIED",
  "payment.created": "PAYMENT_STATUS_CHANGED",
  "payment.allocated": "PAYMENT_STATUS_CHANGED",
  "payment.verified": "PAYMENT_CONFIRMED",
  "banking.advice_evidence_recorded": "BANK_DOCUMENT_RECEIVED",
  "shipping_document.submitted": "LOGISTICS_DOCUMENT_RECEIVED",
  "shipment_lot.status_transition": "SHIPMENT_STATUS_CHANGED",
  "shipment_tracking.manual_event": "SHIPMENT_STATUS_CHANGED",
  "tracking.event_recorded": "SHIPMENT_STATUS_CHANGED",
  "customs.status_updated": "SHIPMENT_STATUS_CHANGED",
  "carrier_booking.created": "SHIPMENT_STATUS_CHANGED",
  "carrier_booking.updated": "SHIPMENT_STATUS_CHANGED",
  "carrier_booking.cancelled": "SHIPMENT_STATUS_CHANGED",
  "delivery.confirmed": "DELIVERY_CONFIRMED",
  "trade_claim.created": "CLAIM_OPENED",
  "trade_claim.resolved": "CLAIM_RESOLVED",
  "screening.match_reviewed": "SANCTIONS_CHECK_COMPLETED",
  "kyb.outcome_recorded": "KYC_CHECK_COMPLETED",
  "invitation.created": "ACCESS_GRANTED",
  "employee.created": "ACCESS_GRANTED",
  "invitation.revoked": "ACCESS_REVOKED",
  "employee.deleted": "ACCESS_REVOKED",
  "audit.export_generated": "EXPORT_GENERATED",
  "finance.report_exported": "EXPORT_GENERATED",
  "audit.integrity_check_completed": "AUDIT_INTEGRITY_CHECK_COMPLETED",
  "audit.integrity_job_completed": "AUDIT_INTEGRITY_CHECK_COMPLETED",
  "audit.correction_recorded": "CORRECTION_RECORDED",
  "audit.sensitive_viewed": "SENSITIVE_RECORD_VIEWED",
};

const VERIFICATION_TYPES: Record<string, (typeof AUDIT_EVENT_VOCABULARY)[number]> = {
  UNDER_REVIEW: "DOCUMENT_REVIEW_STARTED",
  SOURCE_VERIFIED: "DOCUMENT_SOURCE_VERIFIED",
  REJECTED: "DOCUMENT_REJECTED",
};

export function eventTypeOf(action: string, metadata?: Record<string, unknown> | null): AuditEventType {
  if (action === "document.verification_changed") return VERIFICATION_TYPES[String(metadata?.verificationStatus)] ?? "ACTIVITY_RECORDED";
  return MAP[action] ?? "ACTIVITY_RECORDED";
}
