/**
 * The edible oil codes and HS headings the client (Jean) gave on 2026-12-02. The code is printed in the order number
 * (for example RPO-CIF-000123-26) and the HS code in the SCO. Every code is unique, so each can be used for one product.
 */
type OilFamily = { oil: string; slugBase: string; crude: string; refined: string; hsCrude: string; hsRefined: string };

export const OIL_FAMILIES: OilFamily[] = [
  { oil: "Palm", slugBase: "palm", crude: "CPO", refined: "RPO", hsCrude: "1511.10", hsRefined: "1511.90" },
  { oil: "Soybean", slugBase: "soybean", crude: "CSBO", refined: "RSBO", hsCrude: "1507.10", hsRefined: "1507.90" },
  { oil: "Sunflower", slugBase: "sunflower", crude: "CSFO", refined: "RSFO", hsCrude: "1512.11", hsRefined: "1512.19" },
  { oil: "Canola", slugBase: "canola", crude: "CCNO", refined: "RCNO", hsCrude: "1514.11", hsRefined: "1514.19" },
  // Rapeseed has its own codes (client, 2026-12-03: "watch out RRSO, Refined Rapeseed Oil"). Headings as in the client's table.
  { oil: "Rapeseed", slugBase: "rapeseed", crude: "CRSO", refined: "RRSO", hsCrude: "1514.11", hsRefined: "1514.19" },
  { oil: "Coconut", slugBase: "coconut", crude: "CCO", refined: "RCO", hsCrude: "1513.11", hsRefined: "1513.19" },
  { oil: "Corn (Maize)", slugBase: "corn", crude: "CMO", refined: "RMO", hsCrude: "1515.21", hsRefined: "1515.29" },
  { oil: "Palm Kernel", slugBase: "palm-kernel", crude: "CPKO", refined: "RPKO", hsCrude: "1513.21", hsRefined: "1513.29" },
  { oil: "Cottonseed", slugBase: "cottonseed", crude: "CCSO", refined: "RCSO", hsCrude: "1512.21", hsRefined: "1512.29" },
];

export type StandardOilProduct = { slug: string; name: string; code: string; hsCode: string };

export function standardOilProducts(): StandardOilProduct[] {
  return OIL_FAMILIES.flatMap((f) => [
    { slug: `crude-${f.slugBase}-oil`, name: `Crude ${f.oil} Oil`, code: f.crude, hsCode: f.hsCrude },
    { slug: `refined-${f.slugBase}-oil`, name: `Refined ${f.oil} Oil`, code: f.refined, hsCode: f.hsRefined },
  ]);
}
