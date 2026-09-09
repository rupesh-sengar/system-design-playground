import "dotenv/config";
import { getEnv } from "../config/env.js";
import { classifyEmailError } from "../modules/email/email.worker.js";
import { SmtpEmailSender } from "../modules/email/smtp.sender.js";

try {
  const config = getEnv();
  if (!config.email.enabled) throw new Error("Set EMAIL_ENABLED=true after configuring SMTP.");
  await new SmtpEmailSender(config.email).verify();
  console.info("SMTP connection and authentication verified. No email was sent; inbox delivery is not verified.");
} catch (error) {
  console.error("Email configuration/SMTP verification failed. Check server settings and application password.",
    { code: classifyEmailError(error).code });
  process.exitCode = 1;
}
