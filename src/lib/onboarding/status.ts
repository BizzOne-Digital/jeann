import { Types } from "mongoose";
import type { OrganizationOnboardingStatus } from "@/models/Organization";
import type { CisProfileStatus } from "@/models/CisProfile";

export type OnboardingStepKey =
  | "email_verification"
  | "phone_verification"
  | "terms_acceptance"
  | "cis_kyb"
  | "admin_review";

export type OnboardingStep = {
  key: OnboardingStepKey;
  label: string;
  complete: boolean;
  required: boolean;
};

export function buildOnboardingSteps(input: {
  emailVerified: boolean;
  phoneVerified: boolean;
  phoneRequired: boolean;
  /** True when SMS is configured: phone is the primary check and email is secondary. */
  phonePrimary?: boolean;
  termsAccepted: boolean;
  cisStatus?: CisProfileStatus;
  orgOnboardingStatus?: OrganizationOnboardingStatus;
  orgStatus?: string;
}): OnboardingStep[] {
  const cisComplete =
    input.cisStatus === "submitted" ||
    input.cisStatus === "under_review" ||
    input.cisStatus === "approved" ||
    input.cisStatus === "changes_requested" ||
    input.cisStatus === "resubmitted";

  return [
    {
      key: "email_verification",
      label: input.phonePrimary ? "Verify company email (secondary)" : "Verify email",
      complete: input.emailVerified,
      required: !input.phonePrimary,
    },
    {
      key: "phone_verification",
      label: input.phonePrimary ? "Verify phone (primary code)" : "Verify phone",
      complete: input.phoneVerified,
      required: input.phoneRequired,
    },
    {
      key: "terms_acceptance",
      label: "Accept required terms",
      complete: input.termsAccepted,
      required: true,
    },
    {
      key: "cis_kyb",
      label: "Complete your company profile",
      complete: cisComplete,
      required: true,
    },
    {
      key: "admin_review",
      label: "Admin review and approval",
      complete: input.orgStatus === "verified" && input.orgOnboardingStatus === "approved",
      required: true,
    },
  ];
}

export function canAccessTradingFunctions(input: {
  orgStatus?: string;
  orgOnboardingStatus?: OrganizationOnboardingStatus;
  steps: OnboardingStep[];
}): boolean {
  if (input.orgStatus !== "verified") return false;
  if (input.orgOnboardingStatus !== "approved") return false;
  return input.steps.filter((s) => s.required).every((s) => s.complete);
}

/** The terms an organization has to accept, by its type. Other types keep the earlier rule (every published document). */
export function requiredTermsKeysFor(orgType: string | undefined): string[] | null {
  if (orgType === "buyer") return ["buyer_portal_terms", "privacy_notice", "confidentiality_agreement"];
  if (orgType === "supplier") return ["supplier_portal_terms", "privacy_notice", "confidentiality_agreement"];
  return null;
}

export async function loadOnboardingStatusForUser(userId: string, organizationId: string) {
  const { User, CisProfile, TermsAcceptance, TermsDocument } = await import("@/models");
  const user = await User.findById(userId).lean();
  const org = await (await import("@/models")).Organization.findById(organizationId).lean();
  if (!user || !org) return null;

  const cis = await CisProfile.findOne({ organizationId: new Types.ObjectId(organizationId) })
    .sort({ version: -1 })
    .lean();

  // A buyer accepts the buyer terms and a supplier the supplier terms. Counting every published document made onboarding
  // impossible once the supplier terms were published: the buyer was asked to accept terms it is never shown (reported 2026-11-30).
  const requiredKeys = requiredTermsKeysFor(org.type);
  const requiredTerms = await TermsDocument.find({
    requiresAcceptance: true,
    publishedAt: { $ne: null },
    ...(requiredKeys ? { key: { $in: requiredKeys } } : {}),
  }).lean();

  const acceptances = await TermsAcceptance.find({
    userId: new Types.ObjectId(userId),
    organizationId: new Types.ObjectId(organizationId),
  }).lean();

  const acceptedKeys = new Set(
    acceptances.map((a) => `${a.termsKey}:${a.termsVersion}`),
  );

  const termsComplete = requiredTerms.every((doc) =>
    acceptedKeys.has(`${doc.key}:${doc.version}`),
  );

  const { getEnv } = await import("@/lib/config/env");
  const { isSmsConfigured } = await import("@/lib/auth/verification-policy");
  const phonePrimary = isSmsConfigured();
  const phoneRequired = getEnv().REQUIRE_PHONE_OTP || phonePrimary;

  const steps = buildOnboardingSteps({
    emailVerified: Boolean(user.emailVerifiedAt),
    phoneVerified: Boolean(user.phoneVerifiedAt),
    phoneRequired,
    phonePrimary,
    termsAccepted: termsComplete,
    cisStatus: cis?.status,
    orgOnboardingStatus: org.onboardingStatus,
    orgStatus: org.status,
  });

  return {
    organization: {
      id: String(org._id),
      legalName: org.legalName,
      status: org.status,
      onboardingStatus: org.onboardingStatus,
      verificationNotes: org.verificationNotes,
    },
    cis: cis
      ? {
          version: cis.version,
          status: cis.status,
          reviewComments: cis.reviewComments,
          rejectionReason: cis.rejectionReason,
        }
      : null,
    steps,
    canTrade: canAccessTradingFunctions({
      orgStatus: org.status,
      orgOnboardingStatus: org.onboardingStatus,
      steps,
    }),
  };
}
