"use client";

import { useCallback, useEffect, useState } from "react";
import { WorkflowStepper, type WorkflowStepView } from "@/components/portal/WorkflowStepper";
import { TransactionDocumentsPanel } from "@/components/portal/TransactionDocumentsPanel";
import { BuyerLcDetailsForm } from "@/components/portal/BuyerLcDetailsForm";
import { StaffDocumentTools } from "@/components/portal/StaffDocumentTools";
import { TransactionFinancePanel } from "@/components/portal/TransactionFinancePanel";
import { TransactionWorkflowActions } from "@/components/portal/TransactionWorkflowActions";
import { AdminSevenSteps } from "@/components/portal/AdminSevenSteps";
import { ManagerStepControls } from "@/components/portal/ManagerStepControls";
import { DocumentVerificationPanel } from "@/components/portal/DocumentVerificationPanel";
import { CarrierBookingsPanel } from "@/components/portal/CarrierBookingsPanel";
import { ShipmentLotsList } from "@/components/portal/ShipmentLotsList";
import { RequestedDocumentsPanel } from "@/components/portal/RequestedDocumentsPanel";
import { TransactionDetailsCard } from "@/components/portal/TransactionDetailsCard";
import { TransactionStagesCard, type StageSummary } from "@/components/portal/TransactionStagesCard";
import { BuyerInvoicesList } from "@/components/portal/BuyerInvoicesList";
import { TransactionFeesPanel } from "@/components/portal/TransactionFeesPanel";
import { TransactionCostSchedulePanel } from "@/components/portal/TransactionCostSchedulePanel";
import { SupplierForwardPanel } from "@/components/portal/SupplierForwardPanel";
import { InspectionRequestPanel } from "@/components/portal/InspectionRequestPanel";

type Tab = "overview" | "steps" | "workflow" | "documents" | "requested" | "inspection" | "shipments" | "invoices" | "costs" | "fees" | "finance" | "banking";

type TxDetail = {
  transaction: {
    id: string;
    transactionNumber: string;
    transactionType?: string;
    workflowLabel: string;
    workflowStatus: string;
    status?: string;
    locked?: boolean;
    currentStepKey?: string;
    buyerVisibleNotes?: string;
    supplierVisibleNotes?: string;
    internalNotes?: string;
    createdAt?: string;
    closedAt?: string | null;
    lcDeadlineHours?: number;
    lcDeadlineBusinessHours?: boolean;
  };
  workflowSteps?: WorkflowStepView[];
  fisOnRecord?: boolean;
  cisOnRecord?: boolean;
  documents: Array<{
    id: string;
    title: string;
    documentType?: string;
    workflowStatus: string;
    bankingVisible?: boolean;
    currentVersionId?: string | null;
  }>;
  banking: {
    id?: string;
    instrumentId?: string;
    status: string;
    statusLabel?: string;
    instrumentType?: string;
    currency?: string;
    amount?: string;
  } | null;
  allowedTransitions?: string[];
  isInternal?: boolean;
  terms?: Record<string, unknown> | null;
  /** The buyer API names the approved terms this way. */
  commercialTerms?: Record<string, unknown> | null;
  /** Staff only: the two stages of the trade. */
  stages?: { stage1: StageSummary | null; stage2: StageSummary | null };
};

export function TransactionWorkspaceTabs({
  transactionId,
  apiBase,
  mode,
  showFinance = false,
  showStaffActions = false,
  showCostSchedule = false,
}: {
  transactionId: string;
  apiBase: string;
  mode: "buyer" | "supplier";
  showFinance?: boolean;
  showStaffActions?: boolean;
  /** Only the CEO and the General Manager see the cost schedule. */
  showCostSchedule?: boolean;
}) {
  const [tab, setTab] = useState<Tab>("overview");
  const [data, setData] = useState<TxDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch(`${apiBase}/${transactionId}`, { credentials: "same-origin" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Unable to load");
        setData(json);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Error"));
  }, [apiBase, transactionId]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!data) return <p className="text-sm text-[var(--stone)]">Loading transaction…</p>;

  const workflowMode =
    data.transaction.transactionType === "supplier_purchase" ? "supplier" : mode;

  // CIS, RWA and FIS are verification documents: upload, then Finekarts verifies. No blocking rules.
  const rwaNotice =
    workflowMode === "buyer" ? (
      <div className="rounded-lg border border-[var(--line)] bg-white p-4 text-sm text-[var(--stone)]">
        <p className="font-medium text-[var(--navy)]">CIS, RWA and FIS</p>
        <p className="mt-1">
          Finekarts requests these documents in the offer or during the trade discussion. Upload them
          below (types: RWA, CIS and FIS) and Finekarts will verify them. If you need our CIS form,
          ask your trade desk and we will send it to you.
        </p>
      </div>
    ) : null;

  const amendments = data.documents.filter((d) => d.documentType === "contract_amendment");

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" },
    ...(showStaffActions || workflowMode === "supplier" ? [{ id: "steps" as Tab, label: "7 steps" }] : []),
    { id: "workflow", label: "Workflow" },
    { id: "documents", label: "Documents" },
    { id: "requested", label: "Requested documents" },
    // The buyer asks for an inspection at the loading port in the buyer portal (stage 1); staff see it on the buyer order.
    ...(workflowMode === "buyer" ? [{ id: "inspection" as Tab, label: "Inspection" }] : []),
    // Shipment tracking and invoices belong to the transaction, not to a separate menu.
    { id: "shipments", label: "Shipment tracking" },
    ...(workflowMode === "buyer" && !showStaffActions ? [{ id: "invoices" as Tab, label: "Invoices" }] : []),
    // LC, banking and amendment fees, the MT101 deposit and the supplier payment: staff only.
    ...(showStaffActions && showCostSchedule ? [{ id: "costs" as Tab, label: "Cost schedule" }] : []),
    ...(showStaffActions ? [{ id: "fees" as Tab, label: "Fees and payments" }] : []),
    ...(showFinance ? [{ id: "finance" as Tab, label: "Finance" }] : []),
    { id: "banking", label: "Banking" },
  ];
  const shipmentsBase = showStaffActions
    ? "/workspace/shipments"
    : workflowMode === "supplier"
      ? "/portal/supplier/shipments"
      : "/portal/buyer/shipments";

  return (
    <div className="space-y-6">
      <div className="portal-tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className="portal-tab" role="tab" aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="space-y-4">
          <WorkflowStepper
            mode={workflowMode}
            steps={data.workflowSteps}
            currentStepKey={data.transaction.currentStepKey}
          />
          {showStaffActions && workflowMode === "buyer" ? <SupplierForwardPanel transactionId={transactionId} /> : null}
          {showStaffActions && data.stages ? (
            <TransactionStagesCard stage1={data.stages.stage1} stage2={data.stages.stage2} linkBase="/workspace/transactions" />
          ) : null}
          <TransactionDetailsCard
            transaction={data.transaction}
            terms={(data.terms ?? data.commercialTerms) as Record<string, unknown> | null | undefined}
            showLcDeadline={workflowMode === "buyer"}
          />
          <section className="rounded-lg border border-[var(--line)] bg-white p-5">
            <h2 className="font-semibold text-[var(--navy)]">Notes</h2>
            {data.transaction.buyerVisibleNotes ? (
              <p className="mt-2 text-sm">{data.transaction.buyerVisibleNotes}</p>
            ) : null}
            {data.transaction.supplierVisibleNotes ? (
              <p className="mt-2 text-sm">{data.transaction.supplierVisibleNotes}</p>
            ) : null}
            {data.isInternal && data.transaction.internalNotes ? (
              <p className="mt-2 text-sm text-amber-900">{data.transaction.internalNotes}</p>
            ) : null}
          </section>
        </div>
      ) : null}

      {tab === "steps" ? (
        <AdminSevenSteps
          transactionId={transactionId}
          documents={data.documents}
          isLocked={Boolean(data.transaction.locked)}
          onChanged={load}
          onOpenDocuments={() => setTab("documents")}
          variant={workflowMode === "supplier" ? "supplier" : "buyer"}
          isStaff={showStaffActions}
          workflowSteps={data.workflowSteps}
        />
      ) : null}

      {tab === "steps" && showCostSchedule && showStaffActions && !data.transaction.locked ? (
        <ManagerStepControls transactionId={transactionId} steps={data.workflowSteps as never} onChanged={load} />
      ) : null}

      {tab === "workflow" ? (
        <div className="space-y-4">
          <WorkflowStepper
            mode={workflowMode}
            steps={data.workflowSteps}
            currentStepKey={data.transaction.currentStepKey}
          />
          <section className="rounded-lg border border-[var(--line)] bg-white p-4 text-sm">
            <h3 className="font-semibold text-[var(--navy)]">Column 8: Amendments</h3>
            <p className="mt-1 text-xs text-[var(--stone)]">
              Amendments can be requested at any time and are not a blocking step. The bank sets the
              amendment fee and it is added to the total cost of the amended PSA. Upload amendment
              documents on the Documents tab (type: Amendment).
            </p>
            {amendments.length === 0 ? (
              <p className="mt-2 text-[var(--stone)]">No amendments on this transaction.</p>
            ) : (
              <ul className="mt-2 divide-y divide-[var(--line)]">
                {amendments.map((d) => (
                  <li key={d.id} className="flex justify-between gap-2 py-2">
                    <span>{d.title}</span>
                    <span className="text-xs text-[var(--stone)]">{d.workflowStatus.replaceAll("_", " ")}</span>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn btn-secondary mt-3 text-xs" onClick={() => setTab("documents")}>
              Upload or view amendment documents
            </button>
          </section>
          {showStaffActions ? (
            <TransactionWorkflowActions
              transactionId={transactionId}
              allowedTransitions={data.allowedTransitions ?? []}
              isInternal
              onAction={load}
            />
          ) : null}
        </div>
      ) : null}

      {tab === "documents" ? (
        <div className="space-y-6">
          {rwaNotice}
          <TransactionDocumentsPanel
            transactionId={transactionId}
            documents={data.documents}
            canUpload
            onUploaded={load}
            mode={workflowMode}
            isStaff={showStaffActions}
          />
          {showStaffActions && data.isInternal !== false ? <DocumentVerificationPanel transactionId={transactionId} /> : null}
          {showStaffActions && data.isInternal !== false ? (
            <StaffDocumentTools
              transactionId={transactionId}
              documents={data.documents}
              onChanged={load}
            />
          ) : null}
        </div>
      ) : null}

      {tab === "requested" ? (
        <RequestedDocumentsPanel
          transactionId={transactionId}
          mode={workflowMode === "supplier" ? "supplier" : "buyer"}
          isStaff={showStaffActions}
        />
      ) : null}

      {tab === "inspection" && workflowMode === "buyer" ? (
        <InspectionRequestPanel transactionId={transactionId} isStaff={showStaffActions} />
      ) : null}

      {tab === "costs" && showStaffActions && showCostSchedule ? <TransactionCostSchedulePanel transactionId={transactionId} /> : null}
      {tab === "fees" && showStaffActions ? (
        <TransactionFeesPanel transactionId={transactionId} isSupplierOrder={workflowMode === "supplier"} />
      ) : null}

      {tab === "shipments" ? (
        <div className="space-y-6">
          <ShipmentLotsList detailBasePath={shipmentsBase} transactionId={transactionId} />
          {showStaffActions && data.isInternal !== false ? <CarrierBookingsPanel transactionId={transactionId} /> : null}
        </div>
      ) : null}

      {tab === "invoices" ? <BuyerInvoicesList transactionId={transactionId} /> : null}

      {tab === "finance" && showFinance ? (
        <TransactionFinancePanel transactionId={transactionId} canView />
      ) : null}

      {tab === "banking" && !showStaffActions && workflowMode === "buyer" ? (
        <div className="space-y-4">
          {rwaNotice}
          <BuyerLcDetailsForm transactionId={transactionId} onSaved={load} />
        </div>
      ) : null}

      {tab === "banking" ? (
        <section className="rounded-lg border border-[var(--line)] bg-white p-5">
          <h2 className="font-semibold text-[var(--navy)]">Banking</h2>
          {data.banking ? (
            <dl className="mt-3 space-y-2 text-sm">
              {data.banking.instrumentId ? (
                <div>
                  <dt className="text-xs text-[var(--stone)]">Instrument ID</dt>
                  <dd className="font-medium text-[var(--navy)]">{data.banking.instrumentId}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-[var(--stone)]">Type</dt>
                <dd>{data.banking.instrumentType ?? "Banking instrument"}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--stone)]">Status</dt>
                <dd>{data.banking.statusLabel ?? data.banking.status.replaceAll("_", " ")}</dd>
              </div>
              {data.banking.currency && data.banking.amount ? (
                <div>
                  <dt className="text-xs text-[var(--stone)]">Amount</dt>
                  <dd>
                    {data.banking.currency} {data.banking.amount}
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : (
            <p className="mt-2 text-sm text-[var(--stone)]">
              No banking instrument yet. Run <code>npm run seed:phase5</code> for test data, or
              select an instrument once the deal reaches Step 6.
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}
