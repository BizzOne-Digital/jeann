import { FINEKARTS_DETAILS } from "@/lib/contracts/company-details";

/**
 * The letter that goes with an Agent invitation (client's own wording, 2026-12-21). It is placed above the link in the
 * invitation email, so the agent reads the invitation and then opens the link to create the account.
 */
export function agentInvitationLetter(input: { firstName: string; lastName: string; companyAddress?: string; date?: Date }): string {
  const d = FINEKARTS_DETAILS;
  const when = (input.date ?? new Date()).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" });
  const name = [input.firstName, input.lastName].filter(Boolean).join(" ");
  return [
    d.name.toUpperCase(),
    d.address,
    `Tel: ${d.telephone} | Email: ${d.email}`,
    "",
    when,
    "",
    name,
    input.companyAddress ?? "",
    "",
    "Subject: Invitation to Serve as Commodity Trade Agent – Finekarts Incorporated",
    "",
    `Dear ${name},`,
    "",
    "I hope this letter finds you well.",
    "",
    "On behalf of Finekarts Incorporated, I am pleased to formally invite you to collaborate with us as an Authorized Commodity Trade Agent. As we continue to expand our international trade operations across agricultural commodities—including refined and crude edible oils, ICUMSA sugar, coffee, rice, and bulk grains/beans—we believe your network and market expertise would be a valuable asset to our team.",
    "",
    "In this role, you will represent Finekarts Incorporated in sourcing qualified suppliers and buyers, facilitating trade introductions, and assisting with the initial coordination of transactions under our standardized, bank-compliant framework (governed by ICC UCP 600 and Incoterms® 2020).",
    "",
    "All agent commissions and intermediary protections will be formally secured through an executed ICC Non-Circumvention, Non-Disclosure & Working Agreement (NCNDA) and an Irrevocable Master Fee Protection Agreement (IMFPA) prior to the commencement of any live transaction.",
    "",
    "If you are interested in accepting this invitation, please reply with your confirmation along with a copy of your government-issued identification and brief background details so we can prepare our formal Agency Agreement for your review.",
    "",
    "We look forward to the opportunity to work together and build a mutually successful partnership.",
    "",
    "Sincerely,",
    "",
    d.representative,
    d.name,
    d.address,
    `Tel: ${d.telephone}`,
    `Email: ${d.email}`,
  ]
    .filter((line, i, all) => !(line === "" && all[i - 1] === ""))
    .join("\n");
}
