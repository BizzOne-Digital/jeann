/**
 * The client's Commodity Trade Document Matrix (UCP 600 / ISBP 745 aligned), as data. For each shipping document: who issues it,
 * what the LC needs, the intermediary confidentiality rule and the timing. Written exactly from the client's matrix; the
 * client's matrix is the source of truth.
 *
 * endBuyer:
 *   "never"      the matrix says it is never shared with the end buyer. The platform keeps it hidden from the buyer.
 *   "restricted" hidden from the buyer by default; staff may share it only after removing supplier details.
 *   "allowed"    may be shared (the matrix gives only handling advice).
 */
export type Issuer = "carrier" | "seller" | "inspector" | "authority";
export type EndBuyerRule = "never" | "restricted" | "allowed";

export type MatrixEntry = {
  /** Keys of SHIPPING_DOCUMENT_CATALOGUE this row covers. */
  types: string[];
  name: string;
  issuedBy: Issuer[];
  issuerNote: string;
  lcRequirement: string;
  confidentiality: string;
  timing: string;
  endBuyer: EndBuyerRule;
  /** The types of this row that carry the end-buyer rule (default: all of them). */
  endBuyerTypes?: string[];
};

export const ISSUER_LABEL: Record<Issuer, string> = {
  carrier: "Carrier / Freight Forwarder",
  seller: "Seller / Exporter",
  inspector: "Third-Party Inspector (e.g. SGS, Cotecna)",
  authority: "Government / Chamber / Bank",
};

export const DOCUMENT_MATRIX: MatrixEntry[] = [
  { types: ["ocean_bill_of_lading", "master_bill_of_lading", "house_bill_of_lading", "switch_bill_of_lading"], name: "Bill of Lading (MBL / HBL / Switch B/L)", issuedBy: ["carrier"], issuerNote: "Issues", lcRequirement: 'Full set (3/3) clean on board, consigned "To Order" of issuing bank, Freight Prepaid/Collect as per Incoterms', confidentiality: "Use Switch B/L to replace original shipper name with Finekarts Incorporated; ensure first set of MBL/HBL is surrendered to carrier/forwarder before switching", timing: "Issued upon vessel departure / loading at POL; Switch B/L requested before vessel arrival at POD", endBuyer: "allowed" },
  { types: ["sea_waybill", "air_waybill", "cmr_waybill"], name: "Sea Waybill / Air Waybill / CMR Waybill", issuedBy: ["carrier"], issuerNote: "Issues", lcRequirement: "Generally not accepted as title document under standard LC unless specifically permitted in Field 46A", confidentiality: "Less common for blind intermediary trades since shipper name is often visible directly to consignee", timing: "Issued upon cargo receipt / dispatch", endBuyer: "allowed" },
  { types: ["booking_confirmation"], name: "Booking Confirmation", issuedBy: ["carrier"], issuerNote: "Issues", lcRequirement: "Not typically presented to bank for LC drawing", confidentiality: "Keep original booking confidential if it displays supplier pickup details", timing: "Pre-shipment (1-3 weeks before loading)", endBuyer: "restricted" },
  { types: ["equipment_interchange_receipt"], name: "Equipment Interchange Receipt (EIR)", issuedBy: ["carrier"], issuerNote: "Issues", lcRequirement: "Not required for LC presentation", confidentiality: "Operational document only; do not share supplier depot EIR with end buyer", timing: "At container pickup (empty) and gate-in (full)", endBuyer: "never" },
  { types: ["mates_receipt"], name: "Dock Receipt / Mate's Receipt", issuedBy: ["carrier"], issuerNote: "Issues", lcRequirement: "Not normally presented under LC (exchanged for B/L)", confidentiality: "Keep internal; lists actual shipper delivering cargo to port", timing: "Upon delivery of cargo to port terminal / vessel loading", endBuyer: "never" },
  { types: ["delivery_order"], name: "Delivery Order (D/O)", issuedBy: ["carrier"], issuerNote: "Issues", lcRequirement: "Not presented for LC drawing; used at destination after LC settlement", confidentiality: "Ensure D/O references the Switch B/L and Finekarts Incorporated as shipper/seller", timing: "At POD after B/L surrender and freight/THC payment", endBuyer: "allowed" },
  { types: ["cargo_manifest"], name: "Cargo Manifest", issuedBy: ["carrier"], issuerNote: "Issues", lcRequirement: "Not required for LC drawing", confidentiality: "Carrier-to-customs filing; ensure Switch B/L updates align with manifest before arrival", timing: "Submitted 24-72 hours prior to vessel departure/arrival", endBuyer: "allowed" },
  { types: ["freight_invoice"], name: "Freight Invoice", issuedBy: ["carrier"], issuerNote: "Issues", lcRequirement: "Not presented under LC unless reimbursable freight is separately itemized", confidentiality: "Never forward supplier/origin freight invoice to end buyer (reveals actual freight cost & origin party)", timing: "Pre-shipment or prior to cargo release at POD", endBuyer: "never" },
  { types: ["proof_of_delivery"], name: "Proof of Delivery (POD)", issuedBy: ["carrier"], issuerNote: "Issues (signed by Buyer)", lcRequirement: "Not required under standard Sight LC; may be needed for deferred payment / open account", confidentiality: "Ensure carrier driver uses neutral delivery paperwork matching Switch B/L details", timing: "Upon final delivery at buyer's warehouse/facility", endBuyer: "allowed" },
  { types: ["vessel_certificate"], name: "Vessel Certificate / Statement", issuedBy: ["carrier"], issuerNote: "Issues", lcRequirement: "Often required in Field 46A/47A (confirms vessel age, flag, class, ISM compliance, not blacklisted)", confidentiality: "Safe to pass through once issued by carrier/shipping line", timing: "Issued prior to loading or with shipping docs", endBuyer: "allowed" },
  { types: ["verified_gross_mass_certificate"], name: "Verified Gross Mass (VGM) Certificate", issuedBy: ["carrier", "seller"], issuerNote: "Carrier submits to terminal; Seller certifies / issues", lcRequirement: "Not required under standard LC", confidentiality: "Internal SOLAS compliance doc; strip supplier letterhead if ever requested", timing: "Prior to vessel loading cut-off (typically 24-48h before sailing)", endBuyer: "restricted" },
  { types: ["importer_security_filing", "aci_emanifest"], name: "Advance Security Filings (ISF 10+2 / ACI eManifest)", issuedBy: ["carrier", "authority"], issuerNote: "Carrier files / issues; Government receives", lcRequirement: "Not required for LC presentation", confidentiality: "Coordinate with forwarder on how shipper/manufacturer fields are declared to customs", timing: "24 hours prior to vessel loading at POL (US/Canada)", endBuyer: "allowed" },
  { types: ["customs_export_declaration", "customs_import_declaration"], name: "Export & Import Customs Declarations", issuedBy: ["carrier", "seller", "authority"], issuerNote: "Carrier files (as broker); Seller provides data; Government approves / releases", lcRequirement: "Usually not presented under LC; export declaration is internal to origin", confidentiality: "Never share origin export declaration with end buyer (shows supplier & FOB cost)", timing: "Pre-loading (export) and pre-arrival/arrival (import)", endBuyer: "never", endBuyerTypes: ["customs_export_declaration"] },
  { types: ["customs_release_confirmation"], name: "Customs Release Confirmation", issuedBy: ["carrier", "authority"], issuerNote: "Carrier receives; Government issues", lcRequirement: "Not required under LC", confidentiality: "Operational release at destination port", timing: "Upon customs clearance at POD", endBuyer: "allowed" },
  { types: ["commercial_invoice", "pro_forma_invoice"], name: "Commercial Invoice / Proforma Invoice", issuedBy: ["seller"], issuerNote: "Issues", lcRequirement: "Signed, issued in Finekarts Incorporated name, exact LC commodity description, HS code, unit price, Incoterms", confidentiality: "Issue Finekarts' own Commercial Invoice replacing the supplier's invoice in the bank presentation", timing: "Proforma: pre-LC; Commercial: post-loading for LC drawing", endBuyer: "allowed" },
  { types: ["packing_list"], name: "Packing List (or Neutral Packing List)", issuedBy: ["seller"], issuerNote: "Issues", lcRequirement: "Weight, bags/drums count, gross/net weight must match B/L, Invoice, and Inspector certs exactly", confidentiality: "Always use a Neutral Packing List with zero supplier logo, address, or phone/email", timing: "Post-packing / post-loading for LC presentation", endBuyer: "allowed" },
  { types: ["dangerous_goods_declaration"], name: "Dangerous Goods Declaration (DGD)", issuedBy: ["carrier", "seller"], issuerNote: "Carrier verifies; Seller issues", lcRequirement: "Required in LC only if cargo is IMO hazardous (e.g., certain chemicals/ores)", confidentiality: "Mask supplier contact details if intermediary handles transshipment", timing: "Pre-shipment (prior to port gate-in)", endBuyer: "allowed" },
  { types: ["certificate_of_weight_quantity"], name: "Certificate of Weight & Quantity", issuedBy: ["seller", "inspector"], issuerNote: "Seller sometimes issues; Inspector issues (standard for LC)", lcRequirement: "Mandatory in most commodity LCs (SGS/Cotecna/Control Union); must match B/L & Invoice weights", confidentiality: 'Instruct inspector in writing to show "To Order" or Finekarts Incorporated as applicant/shipper (not end supplier)', timing: "At POL during/after loading", endBuyer: "allowed" },
  { types: ["certificate_of_quality"], name: "Certificate of Quality / Analysis (COA)", issuedBy: ["seller", "inspector"], issuerNote: "Seller sometimes issues; Inspector issues (standard for LC)", lcRequirement: "Mandatory; specs must match Field 45A/46A (e.g., ICUMSA 45, moisture, ash, FFA)", confidentiality: "Instruct inspector to omit supplier/mill name or show neutral shipper name", timing: "At POL prior to or during loading", endBuyer: "allowed" },
  { types: ["pre_shipment_inspection_certificate"], name: "Pre-Shipment Inspection (PSI) Certificate", issuedBy: ["inspector"], issuerNote: "Issues", lcRequirement: "Often required for specific destination countries or LC compliance", confidentiality: "Ensure inspector issues clean report without disclosing supplier commercial terms", timing: "Prior to vessel departure at POL", endBuyer: "allowed" },
  { types: ["fumigation_certificate"], name: "Fumigation Certificate", issuedBy: ["carrier", "inspector"], issuerNote: "Carrier handles; Inspector issues (or certified pest agency)", lcRequirement: "Required by LC for agri-commodities / wood packaging", confidentiality: 'Request issuance showing shipper as Finekarts Incorporated or "To Order"', timing: "Post-loading / prior to departure", endBuyer: "allowed" },
  { types: ["certificate_of_origin"], name: "Certificate of Origin (COO)", issuedBy: ["carrier", "seller", "authority"], issuerNote: "Carrier facilitates; Seller applies; Chamber certifies / issues", lcRequirement: "Often required by LC; must be stamped/certified by Chamber of Commerce", confidentiality: "High risk of supplier leak: coordinate neutral COO or note producer/country without supplier contact info if permitted by LC", timing: "Post-loading, prior to bank presentation", endBuyer: "allowed" },
  { types: ["phytosanitary_certificate", "health_veterinary_certificate"], name: "Phytosanitary / Health Certificate", issuedBy: ["carrier", "seller", "authority"], issuerNote: "Carrier lodges; Seller applies; Government issues", lcRequirement: "Mandatory under LC for bulk sugar, grains, pulses, edible oils", confidentiality: "Verify if destination customs allows third-party exporter name on cert", timing: "Pre-shipment / upon loading", endBuyer: "allowed" },
  { types: ["insurance_certificate"], name: "Marine Cargo Insurance Policy / Certificate", issuedBy: ["carrier", "seller", "authority"], issuerNote: "Carrier arranges (CIF); Seller arranges (CIF); Insurer issues", lcRequirement: "Mandatory under CIF/CIP (110% of invoice value, ICC Clause A, claims payable in LC currency)", confidentiality: "Arrange policy directly in Finekarts' name so supplier isn't listed as assured party", timing: "Dated on or before B/L on-board date", endBuyer: "allowed" },
  { types: ["letter_of_credit"], name: "Letter of Credit (MT700) / Bank Guarantees", issuedBy: ["authority"], issuerNote: "Bank issues", lcRequirement: "Master financial instrument governing all document specs (UCP 600 / ISBP 745)", confidentiality: "Use Transferable LC or Back-to-Back LC structure so end buyer and supplier never see each other's pricing or identities", timing: "Pre-shipment (prior to booking/production)", endBuyer: "allowed" },
];

/** Document types the matrix adds to the platform's shipping document catalogue. */
export const MATRIX_NEW_TYPES: Record<string, string> = {
  master_bill_of_lading: "Master Bill of Lading (MBL)",
  house_bill_of_lading: "House Bill of Lading (HBL)",
  switch_bill_of_lading: "Switch Bill of Lading",
  cmr_waybill: "CMR / Inland Waybill",
  booking_confirmation: "Booking Confirmation",
  equipment_interchange_receipt: "Equipment Interchange Receipt (EIR)",
  delivery_order: "Delivery Order (D/O)",
  cargo_manifest: "Cargo Manifest",
  freight_invoice: "Freight Invoice",
  proof_of_delivery: "Proof of Delivery (POD)",
  vessel_certificate: "Vessel Certificate / Statement",
  verified_gross_mass_certificate: "Verified Gross Mass (VGM) Certificate",
  customs_release_confirmation: "Customs Release Confirmation",
  aci_emanifest: "ACI eManifest (Canada)",
};

export function matrixFor(type: string): MatrixEntry | undefined {
  return DOCUMENT_MATRIX.find((m) => m.types.includes(type));
}

/** What the platform does with a document towards the end buyer. */
export function endBuyerRuleFor(type: string): EndBuyerRule {
  const m = matrixFor(type);
  if (!m) return "allowed";
  if (m.endBuyer === "allowed") return "allowed";
  if (m.endBuyerTypes && !m.endBuyerTypes.includes(type)) return "allowed";
  return m.endBuyer;
}

export function issuerLabels(m: MatrixEntry): string {
  return m.issuedBy.map((i) => ISSUER_LABEL[i]).join(", ");
}
