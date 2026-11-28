import { getEnv } from "@/lib/config/env";
import { sendEmail } from "@/lib/email";
import { signBuyerDecisionToken } from "@/lib/admin/buyer-decision-token";

function appUrl() {
  return getEnv().APP_URL.replace(/\/$/, "");
}

function adminNotifyEmail() {
  const env = getEnv();
  return env.ADMIN_NOTIFY_EMAIL || env.INITIAL_ADMIN_EMAIL || null;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * The admin decides a buyer from the email: two clearly labelled buttons (and the plain link for mail programs that show
 * text only). Both open the confirmation page, where nothing is decided until the admin presses a button there, so a mail
 * scanner that opens the links cannot approve or decline anything.
 */
function decisionHtml(input: { intro: string; details: string[]; decisionUrl: string; adminUrl: string }): string {
  const url = escapeHtml(input.decisionUrl);
  const button = (label: string, color: string) =>
    `<a href="${url}" style="display:inline-block;padding:12px 22px;margin:0 8px 8px 0;border-radius:6px;background:${color};color:#ffffff;text-decoration:none;font-weight:bold;font-family:Arial,sans-serif;font-size:14px">${label}</a>`;
  return [
    `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1a2433;line-height:1.5">`,
    `<p>${escapeHtml(input.intro)}</p>`,
    `<p>${input.details.map(escapeHtml).join("<br>")}</p>`,
    `<p>${button("APPROVE this buyer", "#1f7a4d")}${button("DECLINE this buyer", "#b3261e")}</p>`,
    `<p style="font-size:12px;color:#5a6575">Both buttons open the decision page. Nothing is decided until you press Approve or Decline there.</p>`,
    `<p style="font-size:12px;color:#5a6575">Link: <a href="${url}">${url}</a><br>To check more details first: <a href="${escapeHtml(input.adminUrl)}">open the buyer in the admin</a>. The link works for 14 days.</p>`,
    `</div>`,
  ].join("");
}

export async function notifyAdminNewBuyerRegistration(input: {
  organizationName: string;
  contactName: string;
  contactEmail: string;
  country: string;
  organizationId: string;
}) {
  const to = adminNotifyEmail();
  if (!to) return;

  const decisionUrl = `${appUrl()}/buyer-decision?token=${encodeURIComponent(signBuyerDecisionToken(input.organizationId))}`;
  const adminUrl = `${appUrl()}/admin/buyers/${input.organizationId}`;
  await sendEmail({
    to: { email: to, name: "Finekarts Admin" },
    subject: `New buyer registration, approve or decline — ${input.organizationName}`,
    text: [
      "A new buyer organization registered on Finekarts.",
      "",
      `Company: ${input.organizationName}`,
      `Contact: ${input.contactName} <${input.contactEmail}>`,
      `Country: ${input.country}`,
      "",
      "APPROVE or DECLINE this buyer (opens a page with the two buttons, nothing is decided until you press one):",
      decisionUrl,
      "",
      `To check more details first, open the buyer in the admin: ${adminUrl}`,
      "",
      "The link works for 14 days.",
    ].join("\n"),
    html: decisionHtml({
      intro: "A new buyer organization registered on Finekarts.",
      details: [`Company: ${input.organizationName}`, `Contact: ${input.contactName} <${input.contactEmail}>`, `Country: ${input.country}`],
      decisionUrl,
      adminUrl,
    }),
    tags: ["buyer-registration", "admin"],
    metadata: { organizationId: input.organizationId },
  });
}

export async function notifyBuyerRegistrationReceived(input: {
  contactEmail: string;
  contactName: string;
  organizationName: string;
}) {
  await sendEmail({
    to: { email: input.contactEmail, name: input.contactName },
    subject: "Finekarts — registration received",
    text: [
      `Hello ${input.contactName},`,
      "",
      `We received your registration for ${input.organizationName}.`,
      "Our team will review your organization and email you when your buyer portal access is approved.",
      "",
      `Sign in later at: ${appUrl()}/login`,
      "",
      "Finekarts Trade Desk",
    ].join("\n"),
    tags: ["buyer-registration"],
  });
}

/** A buyer pressed "Submit for approval": tell the Finekarts admin and confirm to the buyer. */
export async function notifyBuyerProfileSubmitted(input: {
  organizationName: string;
  contactName: string;
  contactEmail: string;
  organizationId: string;
}) {
  const admin = adminNotifyEmail();
  if (admin) {
    const decisionUrl = `${appUrl()}/buyer-decision?token=${encodeURIComponent(signBuyerDecisionToken(input.organizationId))}`;
    await sendEmail({
      to: { email: admin, name: "Finekarts Admin" },
      subject: `Approve or decline this buyer — ${input.organizationName}`,
      text: [
        "A buyer submitted its company profile and is waiting for your decision.",
        "",
        `Company: ${input.organizationName}`,
        `Contact: ${input.contactName} <${input.contactEmail}>`,
        "",
        "APPROVE or DECLINE this buyer (opens a page with the two buttons, nothing is decided until you press one):",
        decisionUrl,
        "",
        `To check more details first, open the buyer in the admin: ${appUrl()}/admin/buyers/${input.organizationId}`,
        "",
        "The link works for 14 days.",
      ].join("\n"),
      html: decisionHtml({
        intro: "A buyer submitted its company profile and is waiting for your decision.",
        details: [`Company: ${input.organizationName}`, `Contact: ${input.contactName} <${input.contactEmail}>`],
        decisionUrl,
        adminUrl: `${appUrl()}/admin/buyers/${input.organizationId}`,
      }),
      tags: ["buyer-submitted", "admin"],
      metadata: { organizationId: input.organizationId },
    });
  }
  await sendEmail({
    to: { email: input.contactEmail, name: input.contactName },
    subject: "Finekarts — company profile submitted",
    text: [
      `Hello ${input.contactName},`,
      "",
      `We received the company profile for ${input.organizationName}.`,
      "Our team will review it and email you when your buyer account is approved.",
      "",
      "Finekarts Trade Desk",
    ].join("\n"),
    tags: ["buyer-submitted"],
  });
}

export async function notifyBuyerApproved(input: {
  contactEmail: string;
  contactName: string;
  organizationName: string;
}) {
  await sendEmail({
    to: { email: input.contactEmail, name: input.contactName },
    subject: "Finekarts — your buyer account is approved",
    text: [
      `Hello ${input.contactName},`,
      "",
      `Your organization (${input.organizationName}) has been approved.`,
      "You can now sign in and use the buyer portal to submit requests and manage your account.",
      "",
      `Sign in: ${appUrl()}/login`,
      "",
      "Finekarts Trade Desk",
    ].join("\n"),
    tags: ["buyer-approved"],
  });
}

export async function notifyBuyerChangesRequested(input: {
  contactEmail: string;
  contactName: string;
  organizationName: string;
  comment: string;
}) {
  await sendEmail({
    to: { email: input.contactEmail, name: input.contactName },
    subject: "Finekarts — please update your company profile",
    text: [
      `Hello ${input.contactName},`,
      "",
      `We reviewed the company profile for ${input.organizationName} and need a change before approval:`,
      "",
      input.comment,
      "",
      `Update it and press "Submit for approval" again: ${appUrl()}/portal/buyer/cis`,
      "",
      "Finekarts Trade Desk",
    ].join("\n"),
    tags: ["buyer-changes-requested"],
  });
}

export async function notifyBuyerRejected(input: {
  contactEmail: string;
  contactName: string;
  organizationName: string;
  reason?: string;
}) {
  await sendEmail({
    to: { email: input.contactEmail, name: input.contactName },
    subject: "Finekarts — buyer registration update",
    text: [
      `Hello ${input.contactName},`,
      "",
      `We reviewed the registration for ${input.organizationName} and cannot approve access at this time.`,
      input.reason ? `Note: ${input.reason}` : "",
      "",
      "Contact the trade desk if you have questions.",
      "",
      "Finekarts Trade Desk",
    ]
      .filter(Boolean)
      .join("\n"),
    tags: ["buyer-rejected"],
  });
}
