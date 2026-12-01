import { getEnv } from "@/lib/config/env";
import { sendEmail } from "@/lib/email";

const HEADLINE: Record<string, string> = {
  under_review: "is under review",
  accepted: "was accepted and is now an order",
  declined: "was declined",
  more_information_required: "needs more information from you",
};

/** The agent or broker is told by email when Finekarts decides on a submission. No buyer or supplier details are included. */
export async function notifyIntermediaryDecision(input: {
  email: string;
  name: string;
  kind: "agent" | "broker";
  reference: string;
  status: string;
  note?: string;
}) {
  const base = getEnv().APP_URL.replace(/\/$/, "");
  const headline = HEADLINE[input.status];
  if (!headline) return;
  const needsReply = input.status === "more_information_required";
  await sendEmail({
    to: { email: input.email, name: input.name },
    subject: `Finekarts: your submission ${input.reference} ${headline}`,
    text: [
      `Hello ${input.name},`,
      "",
      `Your submission ${input.reference} ${headline}.`,
      input.note ? `\nMessage from Finekarts:\n${input.note}` : "",
      "",
      needsReply
        ? `Please reply in your portal: ${base}/portal/${input.kind}`
        : `You can see it in your portal: ${base}/portal/${input.kind}`,
      "",
      "Finekarts Trade Desk",
    ].join("\n"),
    tags: ["intermediary-decision"],
  });
}
