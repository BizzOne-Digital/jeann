/**
 * The Commodity Trade Services fee schedule (client sheet v4, 2026-12-04). Each transaction picks the services it uses,
 * and the total follows: unit fee x quantity, where the quantity comes from the containers and the payload.
 * Staff only. The rates below are the starting rates; each transaction can change them.
 */
export type CostBasis = "per_mt" | "per_container" | "fixed";

export const COST_CATEGORIES = [
  "Product",
  "Incoterm Option A",
  "Incoterm Option B",
  "Own Logistics",
  "Agent Services",
  "Inspection",
  "Verification",
  "Bank & LC",
  "Insurance & Risk",
  "Trade Admin",
] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];

/**
 * Who handles the logistics. "supplier": the supplier's CIF package. "own": Finekarts hires the logistics company itself and
 * pays the FOB package and the freight separately. "none": the product only. This only sets the starting ticks: any line
 * can still be ticked or unticked on its own, so the FOB and the CIF package can each be included or left out.
 */
export type LogisticsController = "supplier" | "own" | "none";

export type CostLineDef = {
  code: string;
  category: CostCategory;
  label: string;
  /** Text shown for the charge basis, as in the client's sheet (Per MT, Per Container, Per LC ...). */
  basisLabel: string;
  basis: CostBasis;
  unitFee: number;
  /** For a fixed line: the usual quantity (for example 2 wire transfers). */
  defaultQty?: number;
  /** The line follows the logistics controller: on for "own", on for "supplier", or not automatic. */
  auto?: LogisticsController;
  defaultSelected: boolean;
  note: string;
};

const L = (d: CostLineDef) => d;

export const COST_LINES: CostLineDef[] = [
  L({ code: "PRD-01", category: "Product", label: "Base Commodity Cost (Ex-Plant / Ex-Refinery / Ex-Mill)", basisLabel: "Per MT", basis: "per_mt", unitFee: 1000, defaultSelected: true, note: "Pure product price excl. freight/services" }),
  L({ code: "PRD-02", category: "Product", label: "Packaging & Conditioning (Flexitank + Heater Pad / Drums / Bags)", basisLabel: "Per Container", basis: "per_container", unitFee: 450, defaultSelected: true, note: "21 MT food-grade flexitank + heater pad" }),
  L({ code: "LOG-FOB", category: "Incoterm Option A", label: "FOB Origin Package: Origin Drayage, Export Clearance, OTHC & Loading", basisLabel: "Per Container", basis: "per_container", unitFee: 570, auto: "own", defaultSelected: false, note: "Active when Logistics = Own (FOB)" }),
  L({ code: "LOG-CIF", category: "Incoterm Option B", label: "CIF Supplier Package: Ocean Freight + Basic Marine Insurance to Discharge", basisLabel: "Per Container", basis: "per_container", unitFee: 2300, auto: "supplier", defaultSelected: true, note: "Active when Logistics = Supplier (CIF)" }),
  L({ code: "LOG-01", category: "Own Logistics", label: "Ocean Freight (Self-Contracted Liner / NVOCC + BAF/CAF Surcharges)", basisLabel: "Per Container", basis: "per_container", unitFee: 2200, auto: "own", defaultSelected: false, note: "Own carrier contract (FOB mode)" }),
  L({ code: "LOG-02", category: "Own Logistics", label: "Forwarder Handling, VGM Filing, Advance Manifest (ACI/AMS) & B/L Fee", basisLabel: "Per Txn", basis: "fixed", unitFee: 260, defaultQty: 1, auto: "own", defaultSelected: false, note: "Forwarder admin & B/L issuance" }),
  L({ code: "LOG-03", category: "Own Logistics", label: "Destination Port Arrival: DTHC, Port Agency & Delivery Order (D/O)", basisLabel: "Per Container", basis: "per_container", unitFee: 350, auto: "own", defaultSelected: false, note: "Discharge port arrival handling" }),
  L({ code: "LOG-04", category: "Own Logistics", label: "Container / Vessel Live Tracking & Demurrage-Detention Monitoring", basisLabel: "Per Txn", basis: "fixed", unitFee: 45, defaultQty: 1, defaultSelected: true, note: "Live container milestone tracking" }),
  L({ code: "AGT-01", category: "Agent Services", label: "Sourcing / Buying Agent Fee (Paid per MT)", basisLabel: "Per MT", basis: "per_mt", unitFee: 8, defaultSelected: true, note: "Agent paid by metric ton (MT/txn)" }),
  L({ code: "AGT-02", category: "Agent Services", label: "Clearing / Port / Local Liaison Agent Fee (Paid per MT)", basisLabel: "Per MT", basis: "per_mt", unitFee: 5, defaultSelected: false, note: "Agent paid by metric ton (MT/txn)" }),
  L({ code: "AGT-03", category: "Agent Services", label: "Trade / Sales Introducer or Mandate Agent Fee (Paid per MT)", basisLabel: "Per MT", basis: "per_mt", unitFee: 6, defaultSelected: false, note: "Agent commission paid by metric ton" }),
  L({ code: "INS-01", category: "Inspection", label: "Pre-Shipment Inspection (PSI) — Loading, Stuffing & Seal Survey (SGS)", basisLabel: "Per Container", basis: "per_container", unitFee: 280, defaultSelected: true, note: "Third-party loading supervision" }),
  L({ code: "INS-02", category: "Inspection", label: "Weight / Ullage / Draft / Shore-Tank Gauging Survey", basisLabel: "Per Survey", basis: "fixed", unitFee: 300, defaultQty: 1, defaultSelected: false, note: "Optional bulk/shore-tank gauging" }),
  L({ code: "INS-03", category: "Inspection", label: "Laboratory Testing & Certificate of Analysis (COA: FFA, Moisture, IV)", basisLabel: "Per Lot", basis: "fixed", unitFee: 150, defaultQty: 1, defaultSelected: true, note: "Independent lab quality assay" }),
  L({ code: "INS-04", category: "Inspection", label: "Discharge Port Outturn Survey & Composite Sampling", basisLabel: "Per Container", basis: "per_container", unitFee: 250, defaultSelected: true, note: "Protects against short-landing/claims" }),
  L({ code: "VER-01", category: "Verification", label: "Supplier / Buyer KYB, Corporate Registry & Sanctions Verification", basisLabel: "Per Entity", basis: "fixed", unitFee: 50, defaultQty: 1, defaultSelected: true, note: "Corporate registry & compliance check" }),
  L({ code: "VER-02", category: "Verification", label: "Factory / Mill / Refinery Physical Audit & Capacity Verification", basisLabel: "Per Audit", basis: "fixed", unitFee: 650, defaultQty: 1, defaultSelected: false, note: "On-site supplier audit (SGS/BV)" }),
  L({ code: "VER-03", category: "Verification", label: "Certificate of Origin (COO) & Chamber of Commerce Stamping", basisLabel: "Per Set", basis: "fixed", unitFee: 65, defaultQty: 1, defaultSelected: true, note: "Preferential/non-preferential COO" }),
  L({ code: "VER-04", category: "Verification", label: "Phytosanitary, Health, Halal/Kosher, Non-GMO or RSPO Certificate", basisLabel: "Per Set", basis: "fixed", unitFee: 95, defaultQty: 1, defaultSelected: true, note: "Regulatory & sustainability certs" }),
  L({ code: "VER-05", category: "Verification", label: "Consular / Embassy Legalization or Apostille Verification", basisLabel: "Per Doc", basis: "fixed", unitFee: 120, defaultQty: 1, defaultSelected: false, note: "Required by select destination countries" }),
  L({ code: "BNK-01", category: "Bank & LC", label: "Wire / SWIFT / Telegraphic Transfer & Correspondent Bank Fees", basisLabel: "Per Transfer", basis: "fixed", unitFee: 45, defaultQty: 2, defaultSelected: true, note: "Deposit + balance wire transfers" }),
  L({ code: "BNK-02", category: "Bank & LC", label: "FX Conversion Spread / Currency Hedging Execution Fee", basisLabel: "Per Txn", basis: "fixed", unitFee: 150, defaultQty: 1, defaultSelected: false, note: "FX conversion spread / hedging" }),
  L({ code: "BNK-03", category: "Bank & LC", label: "Letter of Credit (LC) Issuance / Opening Fee", basisLabel: "Per LC", basis: "fixed", unitFee: 450, defaultQty: 1, defaultSelected: true, note: "Issuing bank LC opening charge" }),
  L({ code: "BNK-04", category: "Bank & LC", label: "LC Advising, Confirmation & Document Negotiation / Examination Fee", basisLabel: "Per Draw", basis: "fixed", unitFee: 320, defaultQty: 1, defaultSelected: true, note: "Advising/negotiating bank charges" }),
  L({ code: "BNK-05", category: "Bank & LC", label: "LC Amendment Fees (Extensions, Quantity, Port, or Spec Changes)", basisLabel: "Per Amendment", basis: "fixed", unitFee: 125, defaultQty: 1, defaultSelected: false, note: "Tick if the LC is amended" }),
  L({ code: "BNK-06", category: "Bank & LC", label: "LC Discrepancy Fee & International Courier of Original Banking Docs", basisLabel: "Per Set", basis: "fixed", unitFee: 85, defaultQty: 1, defaultSelected: true, note: "DHL/FedEx original B/L & docs" }),
  L({ code: "RSK-01", category: "Insurance & Risk", label: "Marine Cargo Insurance (All-Risk 110% Value — Active when Own Logistics)", basisLabel: "Per Txn", basis: "fixed", unitFee: 490, defaultQty: 1, auto: "own", defaultSelected: false, note: "Buyer insures when Own logistics" }),
  L({ code: "RSK-02", category: "Insurance & Risk", label: "Trade Credit / Non-Payment or Performance Bond / SBLC Fee", basisLabel: "Per Txn", basis: "fixed", unitFee: 600, defaultQty: 1, defaultSelected: false, note: "Optional credit/performance cover" }),
  L({ code: "ADM-01", category: "Trade Admin", label: "Contract Drafting / Legal Review & Trade Administration Fee", basisLabel: "Per MT", basis: "per_mt", unitFee: 2, defaultSelected: true, note: "SPA legal & trade admin per MT" }),
];

export const COST_LINE_CODES = COST_LINES.map((l) => l.code);

export type CostParams = {
  logisticsController: LogisticsController;
  containers: number;
  payloadPerContainer: number;
  numberOfTransactions: number;
  /** The product price per MT of this transaction. When set, the base commodity cost follows it. Empty: the example rate. */
  productPricePerMt?: number;
};

export const DEFAULT_COST_PARAMS: CostParams = { logisticsController: "supplier", containers: 5, payloadPerContainer: 21, numberOfTransactions: 1 };

/** What the transaction changed for one line. Anything left out uses the schedule's own value. */
export type CostLineInput = { code: string; selected?: boolean; unitFee?: number; qty?: number };

export type CostLineResult = CostLineDef & {
  selected: boolean;
  unitFee: number;
  qty: number;
  perTxn: number;
  entire: number;
  perMt: number;
};

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function totalVolumeMt(p: CostParams) {
  return p.containers * p.payloadPerContainer;
}

/** The lines that switch on with the logistics controller (own: FOB package and own freight; supplier: CIF package). */
export function autoSelection(controller: LogisticsController): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const l of COST_LINES) if (l.auto) out[l.code] = controller !== "none" && l.auto === controller;
  return out;
}

export function computeCostSchedule(params: CostParams, inputs: CostLineInput[] = []) {
  const byCode = new Map(inputs.map((i) => [i.code, i]));
  const mtPerTxn = totalVolumeMt(params);
  const volumeAll = mtPerTxn * params.numberOfTransactions;
  const auto = autoSelection(params.logisticsController);

  const lines: CostLineResult[] = COST_LINES.map((def) => {
    const input = byCode.get(def.code);
    const selected = input?.selected ?? (def.code in auto ? auto[def.code] : def.defaultSelected);
    // The base commodity cost follows the product price per MT of the transaction, unless this line was set by hand.
    const followsPrice = def.code === "PRD-01" && params.productPricePerMt !== undefined && params.productPricePerMt > 0;
    const unitFee = input?.unitFee ?? (followsPrice ? (params.productPricePerMt as number) : def.unitFee);
    const derived = def.basis === "per_mt" ? mtPerTxn : def.basis === "per_container" ? params.containers : undefined;
    const qty = derived ?? input?.qty ?? def.defaultQty ?? 1;
    const perTxn = selected ? round2(unitFee * qty) : 0;
    const entire = round2(perTxn * params.numberOfTransactions);
    return { ...def, selected, unitFee, qty, perTxn, entire, perMt: volumeAll > 0 ? round2(entire / volumeAll) : 0 };
  });

  const byCategory = COST_CATEGORIES.map((category) => {
    const rows = lines.filter((l) => l.category === category);
    const entire = round2(rows.reduce((s, l) => s + l.entire, 0));
    return {
      category,
      ticked: rows.filter((l) => l.selected).length,
      perTxn: round2(rows.reduce((s, l) => s + l.perTxn, 0)),
      entire,
      perMt: volumeAll > 0 ? round2(entire / volumeAll) : 0,
    };
  });

  const totalPerTxn = round2(lines.reduce((s, l) => s + l.perTxn, 0));
  const totalEntire = round2(lines.reduce((s, l) => s + l.entire, 0));
  const productEntire = byCategory.find((c) => c.category === "Product")?.entire ?? 0;
  return {
    volumePerTxnMt: mtPerTxn,
    volumeAllMt: volumeAll,
    lines,
    byCategory,
    totalPerTxn,
    totalEntire,
    nonProductEntire: round2(totalEntire - productEntire),
    perMt: volumeAll > 0 ? round2(totalEntire / volumeAll) : 0,
  };
}
