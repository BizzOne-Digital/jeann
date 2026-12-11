import { createHash, randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";

export const END_BUYER_LINK_HOURS = 72;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a link that expires after 72 hours. The token is returned once; only its hash is stored. */
export async function createEndBuyerLink(input: {
  transactionId: string;
  documentId: string;
  organizationId: string;
  agentOrganizationId: string;
  createdByUserId: string;
  purpose?: "fill" | "sign";
  now?: Date;
}) {
  await tryConnectMongo();
  const { EndBuyerLink } = await import("@/models");
  const token = randomBytes(32).toString("base64url");
  const now = input.now ?? new Date();
  const link = await EndBuyerLink.create({
    tokenHash: hashToken(token),
    transactionId: new Types.ObjectId(input.transactionId),
    documentId: new Types.ObjectId(input.documentId),
    organizationId: new Types.ObjectId(input.organizationId),
    agentOrganizationId: new Types.ObjectId(input.agentOrganizationId),
    createdByUserId: new Types.ObjectId(input.createdByUserId),
    purpose: input.purpose ?? "fill",
    expiresAt: new Date(now.getTime() + END_BUYER_LINK_HOURS * 3600 * 1000),
  });
  return { token, linkId: String(link._id), expiresAt: link.expiresAt as Date };
}

export type LinkProblem = "not_found" | "expired" | "revoked" | "already_submitted";

/** Finds the link for a token. A wrong, expired, revoked or used token gives the same kind of answer to the caller. */
export async function resolveEndBuyerLink(token: string, opts: { countOpen?: boolean; now?: Date } = {}) {
  await tryConnectMongo();
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { problem: "not_found" as LinkProblem };
  const { EndBuyerLink } = await import("@/models");
  const link = await EndBuyerLink.findOne({ tokenHash: hashToken(token) }).lean();
  if (!link) return { problem: "not_found" as LinkProblem };
  const now = opts.now ?? new Date();
  if (link.revokedAt) return { problem: "revoked" as LinkProblem };
  if (link.expiresAt <= now) return { problem: "expired" as LinkProblem };
  if (link.submittedAt) return { problem: "already_submitted" as LinkProblem };
  if (opts.countOpen) await EndBuyerLink.updateOne({ _id: link._id }, { $inc: { openCount: 1 }, $set: { lastOpenedAt: now } });
  return { link };
}
