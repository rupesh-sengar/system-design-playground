import { normalizeEmailAddress, type EmailConfig } from "./email.config.js";
import type { QueuedEmail } from "./email.repository.js";

export interface EmailMessage {
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
}

export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]!);

const field = (payload: Record<string, unknown>, key: string, fallback = "Not provided"): string =>
  typeof payload[key] === "string" && payload[key] ? payload[key] as string : fallback;

const render = (
  to: string, replyTo: string, subject: string, paragraphs: string[],
  action?: { label: string; url: string },
): EmailMessage => ({
  to, replyTo, subject,
  text: ["System Design Park", subject, ...paragraphs,
    ...(action ? [`${action.label}: ${action.url}`] : []),
    "This is a service notification from System Design Park."].join("\n\n"),
  html: `<!doctype html><html lang="en"><body style="margin:0;background:#f6f7f9;color:#182230;font-family:Arial,sans-serif;line-height:1.6"><main style="max-width:520px;margin:32px auto;padding:32px;background:#fff;border:1px solid #e4e7ec;border-radius:12px"><p style="font-size:13px;color:#667085;margin:0 0 20px">SYSTEM DESIGN PARK</p><h1 style="font-size:22px;line-height:1.3;margin:0 0 20px">${escapeHtml(subject)}</h1>${paragraphs.map((paragraph) => `<p style="margin:0 0 16px;white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(paragraph)}</p>`).join("")}${action ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#182230;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px">${escapeHtml(action.label)}</a></p>` : ""}<p style="font-size:12px;color:#667085;margin:28px 0 0">This is a service notification from System Design Park.</p></main></body></html>`,
});

export const createEmailMessage = (
  message: QueuedEmail, config: EmailConfig, frontendBaseUrl: string,
): EmailMessage | null => {
  const data = message.payload;
  // Never construct links from request Host headers, report paths, or user input.
  const base = new URL(frontendBaseUrl);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password) {
    throw new Error("Invalid email application URL.");
  }
  const to = normalizeEmailAddress(message.audience === "admin"
    ? message.kind === "issue.reported" ? config.supportTo : config.adminTo
    : message.recipient_email);
  if (!to) return null;
  const statusAction = { label: "View status", url: new URL("/?waitlist=open", base).href };

  switch (message.kind) {
    case "beta.requested":
      if (message.audience === "admin") {
        return render(to, normalizeEmailAddress(data.email) ?? config.replyTo,
          data.reapplication ? "New beta re-request" : "New beta request", [
            `Applicant: ${field(data, "name")}\nEmail: ${field(data, "email")}`,
            `Role: ${field(data, "role").replaceAll("_", " ")}\nExperience: ${field(data, "experienceLevel").replaceAll("_", " ")}\nGoal: ${field(data, "primaryGoal").replaceAll("_", " ")}`,
            "This request needs manual approval. Contact details are supplied by the applicant.",
          ], { label: "Review request", url: new URL("/beta-approvals", base).href });
      }
      return render(to, config.replyTo,
        data.reapplication ? "Your new beta request is received" : "You're on the beta waitlist", [
          "We've received your request. Access is subject to review and is not approved yet.",
          "We'll email you when your request is approved. You can check its status in the app.",
        ], statusAction);
    case "beta.approved": {
      const expiration = typeof data.accessExpiresAt === "string" ? new Date(data.accessExpiresAt) : null;
      return render(to, config.replyTo, "Your beta access is approved", [
        "Your beta request has been approved, with Plus features included during your beta access. No purchase is required.",
        ...(expiration && Number.isFinite(expiration.getTime())
          ? [`Beta access ends ${expiration.toISOString().replace("T", " ").replace(".000Z", " UTC")}.`]
          : ["Beta access may be changed or ended during the beta period."]),
        "Sign in to see your current access and start exploring.",
      ], { label: "Open System Design Park", url: new URL("/", base).href });
    }
    case "beta.revoked":
      return render(to, config.replyTo, "Your beta access has ended", [
        "Your beta access has been revoked. Any separate paid subscription is unchanged.",
        "You can submit a new request from the waitlist popup. A new request requires approval.",
      ], statusAction);
    case "issue.reported":
      return render(to, normalizeEmailAddress(data.reporterEmail) ?? config.replyTo,
        "New issue report", [
          `Reference: ${field(data, "reportId")}\nCategory: ${field(data, "category")}`,
          field(data, "title"), field(data, "description"),
          `Page: ${field(data, "pagePath")}`,
          `Contact: ${field(data, "reporterName")}\nEmail: ${field(data, "reporterEmail")}`,
          "Contact details are unverified. Reply to this email to follow up when an address is provided.",
        ]);
  }
};
