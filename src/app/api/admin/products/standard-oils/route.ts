import { NextResponse } from "next/server";
import { adminDeniedResponse, requireAdminApiSession } from "@/lib/admin/require-admin-api";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { standardOilProducts } from "@/lib/products/standard-oils";

export const runtime = "nodejs";

/**
 * Adds the standard crude and refined edible oils with their codes and HS headings.
 * New products are created as drafts (nothing becomes public). A product that already exists keeps everything it has:
 * only an empty code or HS code is filled in. A code that another product already uses is skipped and reported.
 */
export async function POST() {
  const session = await requireAdminApiSession();
  if (!session) return adminDeniedResponse();
  if (!(await tryConnectMongo())) {
    return NextResponse.json({ error: "Service temporarily unavailable." }, { status: 503 });
  }

  try {
    const { Product, ProductCategory } = await import("@/models");
    let category = await ProductCategory.findOne({ deletedAt: null, $or: [{ slug: /oil/i }, { name: /oil/i }] });
    if (!category) {
      category = await ProductCategory.create({ slug: "edible-oils", name: "Edible oils", status: "draft" });
    }

    const created: string[] = [];
    const updated: string[] = [];
    const skipped: string[] = [];

    for (const item of standardOilProducts()) {
      const codeOwner = await Product.findOne({ code: item.code, deletedAt: null }).select("slug").lean();
      const existing = await Product.findOne({ slug: item.slug, deletedAt: null });
      if (codeOwner && codeOwner.slug !== item.slug) {
        skipped.push(`${item.code} (already used by ${codeOwner.slug})`);
        continue;
      }
      if (!existing) {
        await Product.create({
          slug: item.slug,
          name: item.name,
          categoryId: category._id,
          code: item.code,
          hsCode: item.hsCode,
          status: "draft",
          incotermOptions: ["FOB", "CIF"],
        });
        created.push(item.code);
        continue;
      }
      const set: Record<string, string> = {};
      if (!existing.code) set.code = item.code;
      if (!existing.hsCode) set.hsCode = item.hsCode;
      if (Object.keys(set).length) {
        await Product.updateOne({ _id: existing._id }, { $set: set });
        updated.push(item.code);
      }
    }

    return NextResponse.json({ ok: true, created, updated, skipped });
  } catch (error) {
    console.error("[admin/products/standard-oils POST]", error);
    return NextResponse.json({ error: "Unable to add the standard oils." }, { status: 500 });
  }
}
