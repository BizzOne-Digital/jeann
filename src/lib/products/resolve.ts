import { tryConnectMongo } from "@/lib/db/mongoose";

export type CodedProduct = { id: string; name: string; code: string };

/** Products that have an order code (RPO, CPO, RSFO, ...). The code is printed at the start of the order number. */
export async function listCodedProducts(): Promise<CodedProduct[]> {
  await tryConnectMongo();
  const { Product } = await import("@/models");
  const rows = await Product.find({ deletedAt: null, code: { $type: "string" } }).select("name code").sort({ name: 1 }).lean();
  return rows.filter((p) => p.code).map((p) => ({ id: String(p._id), name: p.name, code: String(p.code) }));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The product with an order code that a typed or chosen product name stands for (exact name, ignoring case and punctuation). */
export async function matchProductByName(name: string | undefined | null): Promise<CodedProduct | null> {
  if (!name || !name.trim()) return null;
  const wanted = norm(name);
  return (await listCodedProducts()).find((p) => norm(p.name) === wanted) ?? null;
}
