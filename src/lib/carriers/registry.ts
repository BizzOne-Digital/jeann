/**
 * The logistics companies offered on the platform. The list comes from the client's own list of companies.
 * `apiAccess` is deliberately "to_confirm" for all of them: which API of each company is the right one, and whether
 * it is open or only for commercial customers, has to be checked company by company before a real connection is built.
 */
export type CarrierCatalogEntry = {
  key: string;
  name: string;
  kind: "freight_forwarder" | "ocean_carrier";
  headquarters: string;
  note?: string;
  apiAccess: "to_confirm";
};

export const CARRIER_CATALOG: CarrierCatalogEntry[] = [
  { key: "sinotrans", name: "Sinotrans Ltd.", kind: "freight_forwarder", headquarters: "China", apiAccess: "to_confirm" },
  { key: "kuehne-nagel", name: "Kuehne + Nagel", kind: "freight_forwarder", headquarters: "Switzerland", apiAccess: "to_confirm" },
  { key: "dsv", name: "DSV (includes DB Schenker)", kind: "freight_forwarder", headquarters: "Denmark", apiAccess: "to_confirm" },
  { key: "dhl", name: "DHL Supply Chain & Global Forwarding", kind: "freight_forwarder", headquarters: "Germany", apiAccess: "to_confirm" },
  { key: "cosco-logistics", name: "COSCO Shipping Logistics", kind: "freight_forwarder", headquarters: "China", note: "Logistics arm of an ocean carrier.", apiAccess: "to_confirm" },
  { key: "ningbo-southeast", name: "Ningbo Port Southeast Logistics Group", kind: "freight_forwarder", headquarters: "China", apiAccess: "to_confirm" },
  { key: "nippon-express", name: "Nippon Express", kind: "freight_forwarder", headquarters: "Japan", apiAccess: "to_confirm" },
  { key: "ceva", name: "CEVA Logistics (CMA CGM Group)", kind: "freight_forwarder", headquarters: "France", note: "Logistics arm of an ocean carrier.", apiAccess: "to_confirm" },
  { key: "lx-pantos", name: "LX Pantos", kind: "freight_forwarder", headquarters: "South Korea", apiAccess: "to_confirm" },
  { key: "ch-robinson", name: "C.H. Robinson", kind: "freight_forwarder", headquarters: "United States", apiAccess: "to_confirm" },
  { key: "msc", name: "MSC (Mediterranean Shipping Company)", kind: "ocean_carrier", headquarters: "Switzerland", note: "Added separately by the client. DCSA-style booking, schedules and tracking APIs; needs a myMSC account and a commercial relationship.", apiAccess: "to_confirm" },
];

export function catalogEntry(key: string) {
  return CARRIER_CATALOG.find((c) => c.key === key);
}
