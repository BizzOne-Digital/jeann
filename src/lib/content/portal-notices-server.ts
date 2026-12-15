import { tryConnectMongo } from "@/lib/db/mongoose";
import { mergeNotices, type NoticeKey } from "@/lib/content/portal-notices";

/** The edited text of every notice (or the built-in text). Never throws: the portal must always have a warning to show. */
export async function getPortalNotices(): Promise<Record<NoticeKey, string>> {
  try {
    if (await tryConnectMongo()) {
      const { PortalNotice } = await import("@/models");
      const rows = await PortalNotice.find({}).select("key text").lean();
      const overrides: Record<string, string> = {};
      for (const r of rows as Array<{ key: string; text: string }>) overrides[r.key] = r.text;
      return mergeNotices(overrides);
    }
  } catch (error) {
    console.error("[portal-notices]", error);
  }
  return mergeNotices(undefined);
}
