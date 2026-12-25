import { Types } from "mongoose";
import { tryConnectMongo } from "@/lib/db/mongoose";
import { latestVersionPerKey, requiredTermsKeysFor } from "@/lib/onboarding/status";

export type PendingTerm = { key: string; version: number; title: string; body: string };

const ROLES: Record<"agent" | "broker", string[]> = {
  agent: ["agent_org_admin", "agent_member"],
  broker: ["broker_org_admin", "broker_member"],
};

/**
 * The published terms an agent or broker account has not accepted yet (newest version of each). Nothing is pending until the
 * administrator publishes a text, and a saved draft is never required.
 */
export async function pendingIntermediaryTerms(
  kind: "agent" | "broker",
  userId: string,
  organizationId: string,
): Promise<PendingTerm[]> {
  await tryConnectMongo();
  const { TermsDocument, TermsAcceptance } = await import("@/models");
  const keys = requiredTermsKeysFor(kind) ?? [];
  const published = await TermsDocument.find({
    key: { $in: keys },
    requiresAcceptance: true,
    publishedAt: { $ne: null },
  }).lean();
  const required = latestVersionPerKey(published);
  if (!required.length) return [];
  const acceptances = await TermsAcceptance.find({
    userId: new Types.ObjectId(userId),
    organizationId: new Types.ObjectId(organizationId),
  }).lean();
  const accepted = new Set(acceptances.map((a) => `${a.termsKey}:${a.termsVersion}`));
  return required
    .filter((d) => !accepted.has(`${d.key}:${d.version}`))
    .map((d) => ({ key: d.key, version: d.version, title: d.title, body: d.body }));
}

/** The agent or broker organization of a signed-in user, and the terms still waiting for acceptance. */
export async function intermediaryTermsGate(kind: "agent" | "broker", userId: string) {
  await tryConnectMongo();
  const { OrganizationMembership } = await import("@/models");
  const membership = await OrganizationMembership.findOne({
    userId: new Types.ObjectId(userId),
    status: "active",
    deletedAt: null,
    roles: { $in: ROLES[kind] },
  }).lean();
  if (!membership) return { organizationId: null as string | null, pending: [] as PendingTerm[] };
  const organizationId = String(membership.organizationId);
  return { organizationId, pending: await pendingIntermediaryTerms(kind, userId, organizationId) };
}
