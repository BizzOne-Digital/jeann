import {
  BUYER_ICPO_LEGAL_WARNING,
  BUYER_ICPO_REVIEW_NOTICE,
  BUYER_LOI_REVIEW_NOTICE,
  BUYER_PROFILE_MAINTENANCE_DISCLAIMER,
  BUYER_PSA_DEFINITION,
  ICPO_SPECIFICATION_NOTE,
} from "@/lib/content/buyer-portal-guidance";

/**
 * The warnings and notices of the buyer portal that Finekarts can edit in the admin. Each has the built-in text, and a
 * stronger version worded around the ICC rules (Incoterms 2020, UCP 600). The stronger wording is a DRAFT: it has to be
 * reviewed by Finekarts' legal counsel before it is used.
 */
export type NoticeKey =
  | "icpo_legal_warning"
  | "icpo_specification_note"
  | "profile_maintenance"
  | "icpo_review_notice"
  | "loi_review_notice"
  | "psa_definition";

export type NoticeDefinition = {
  key: NoticeKey;
  label: string;
  where: string;
  defaultText: string;
  stronger: string;
};

export const NOTICE_DEFINITIONS: NoticeDefinition[] = [
  {
    key: "icpo_legal_warning",
    label: "ICPO legal warning",
    where: "Side panel of the buyer's New transaction page, next to the ICPO form.",
    defaultText: BUYER_ICPO_LEGAL_WARNING,
    stronger:
      "Submitting an Irrevocable Corporate Purchase Order (ICPO) is a serious commercial step and a representation that the buyer is ready, willing and able to purchase on the terms stated. Trade terms are interpreted under the ICC Incoterms® 2020 rules and, where payment is by documentary credit, under the ICC Uniform Customs and Practice for Documentary Credits (UCP 600). A documentary credit is separate from the sale contract: banks deal with documents and not with the goods, so every document must comply strictly with the terms of the credit. Nothing on this portal is a binding contract until a Purchase and Sale Agreement (PSA) is issued, signed, and stamped by both parties. Any false statement about the buyer's identity, authority or funds may lead to immediate termination of the transaction.",
  },
  {
    key: "icpo_specification_note",
    label: "Specification note",
    where: "Orange note under Product specification in the ICPO form, and printed on generated ICPO documents.",
    defaultText: ICPO_SPECIFICATION_NOTE,
    stronger:
      "Note: Indicative commercial specifications only. Final quality, quantity and tolerances are determined by the independent inspection and the Certificate of Analysis (CoA) at the loading port, the applicable standards, and the signed PSA. Under ICC UCP 600 the documents presented to the bank must correspond to the terms of the credit, so the description of the goods on every document must match the PSA and the letter of credit.",
  },
  {
    key: "profile_maintenance",
    label: "Company profile notice",
    where: "Yellow banner at the top of the buyer portal.",
    defaultText: BUYER_PROFILE_MAINTENANCE_DISCLAIMER,
    stronger:
      "Your company profile is part of the know-your-customer (KYC) and anti-money-laundering checks that banks and Finekarts must complete under international banking practice. You must update it promptly if your company name, registered address, ownership, directors, authorised signatories or primary contact change. Outdated or inaccurate information may delay trade desk review, banking or shipment documents, and may lead to suspension of your account.",
  },
  {
    key: "icpo_review_notice",
    label: "Message after the ICPO is submitted",
    where: "Shown to the buyer right after submitting an ICPO, and in the submit response.",
    defaultText: BUYER_ICPO_REVIEW_NOTICE,
    stronger:
      "Your ICPO has been submitted for review. Our trade desk will verify the key fields against our payment terms and the requirements of the future PSA, including Incoterms® 2020 and the documentary credit terms under ICC UCP 600. If accepted in principle, we will respond with a Purchase and Sale Agreement (PSA) that incorporates the commercial points of your ICPO. Submitting an ICPO does not create a binding contract.",
  },
  {
    key: "loi_review_notice",
    label: "Message after an LOI is uploaded",
    where: "Shown to the buyer after uploading a Letter of Intent.",
    defaultText: BUYER_LOI_REVIEW_NOTICE,
    stronger:
      "You uploaded a Letter of Intent (LOI). An LOI is non-binding and does not oblige either party to proceed. Review typically takes longer because specifications, Incoterms® 2020, payment (including any documentary credit under ICC UCP 600) and logistics are discussed from scratch.",
  },
  {
    key: "psa_definition",
    label: "What the PSA is",
    where: "Buyer portal, Help page (trade documents).",
    defaultText: BUYER_PSA_DEFINITION,
    stronger:
      "The PSA (Purchase and Sale Agreement) is the binding contract between the buyer and the seller. Portal submissions and ICPOs are not the contract until a PSA is issued, signed, and stamped by both parties. Trade terms in the PSA are interpreted under ICC Incoterms® 2020, and any documentary credit issued for it is governed by ICC UCP 600.",
  },
];

export const NOTICE_KEYS = NOTICE_DEFINITIONS.map((d) => d.key) as NoticeKey[];

/** The text to show for every notice: the edited text when there is one, otherwise the built-in text. */
export function mergeNotices(overrides: Partial<Record<string, string>> | undefined): Record<NoticeKey, string> {
  const out = {} as Record<NoticeKey, string>;
  for (const def of NOTICE_DEFINITIONS) {
    const edited = overrides?.[def.key]?.trim();
    out[def.key] = edited ? edited : def.defaultText;
  }
  return out;
}
