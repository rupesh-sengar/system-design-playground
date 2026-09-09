import { z } from "zod";

const optionalValue = z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? undefined : value,
  z.string().trim().min(1).optional(),
);

const schema = z.object({
  EMAIL_ENABLED: z.enum(["true", "false"]).default("false"),
  SMTP_HOST: optionalValue,
  SMTP_PORT: z.coerce.number().refine((port) => port === 465 || port === 587).default(465),
  SMTP_USER: optionalValue,
  // Do not trim passwords: whitespace can be part of an application password.
  SMTP_PASSWORD: z.string().optional(),
  EMAIL_FROM: optionalValue,
  EMAIL_FROM_NAME: z.string().trim().min(1).max(100).default("System Design Park"),
  EMAIL_REPLY_TO: optionalValue,
  EMAIL_ADMIN_TO: optionalValue,
  EMAIL_SUPPORT_TO: optionalValue,
});

export interface EmailConfig {
  enabled: boolean;
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
  fromName: string;
  replyTo: string;
  adminTo: string;
  supportTo: string;
}

export const normalizeEmailAddress = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const parsed = z.string().email().max(320).safeParse(value.trim());
  return parsed.success ? parsed.data : null;
};

export const readEmailConfig = (
  environment: Record<string, string | undefined>,
): EmailConfig => {
  const input = schema.parse(environment);
  const enabled = input.EMAIL_ENABLED === "true";
  const config: EmailConfig = {
    enabled,
    host: input.SMTP_HOST ?? "",
    port: input.SMTP_PORT,
    user: input.SMTP_USER ?? "",
    password: input.SMTP_PASSWORD ?? "",
    from: input.EMAIL_FROM ?? "",
    fromName: input.EMAIL_FROM_NAME,
    replyTo: input.EMAIL_REPLY_TO ?? input.EMAIL_FROM ?? "",
    adminTo: input.EMAIL_ADMIN_TO ?? "",
    supportTo: input.EMAIL_SUPPORT_TO ?? input.EMAIL_ADMIN_TO ?? "",
  };

  if (enabled) {
    // Name missing settings only; never put credential values in an error.
    const required = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "EMAIL_FROM", "EMAIL_ADMIN_TO", "DATABASE_URL"];
    const missing = required.filter((key) => !environment[key]?.trim());
    if (missing.length) throw new Error(`Email requires: ${missing.join(", ")}.`);
    for (const [name, address] of Object.entries({
      SMTP_USER: config.user, EMAIL_FROM: config.from, EMAIL_REPLY_TO: config.replyTo,
      EMAIL_ADMIN_TO: config.adminTo, EMAIL_SUPPORT_TO: config.supportTo,
    })) {
      if (!normalizeEmailAddress(address)) throw new Error(`${name} must be a single email address.`);
    }
    if (!/^[a-z0-9.-]+$/i.test(config.host)) throw new Error("SMTP_HOST must be a hostname.");
    if (/[\r\n]/.test(config.fromName)) throw new Error("EMAIL_FROM_NAME must be a single line.");
    const appUrl = new URL(environment.FRONTEND_BASE_URL ?? "http://localhost:5173");
    if (!["http:", "https:"].includes(appUrl.protocol) || appUrl.username || appUrl.password) {
      throw new Error("FRONTEND_BASE_URL must be an HTTP(S) URL without credentials.");
    }
  }
  return config;
};
