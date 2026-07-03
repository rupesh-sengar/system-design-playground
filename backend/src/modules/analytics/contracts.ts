import { z } from "zod";

const MAX_ANALYTICS_BATCH_SIZE = 20;

const analyticsEventNameSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,80}$/);

const analyticsPropertiesSchema = z
  .record(z.unknown())
  .default({})
  .refine(
    (value) => JSON.stringify(value).length <= 8_000,
    "Analytics event properties must be 8 KB or smaller.",
  );

const nullableTrimmedStringSchema = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .transform((value) => (value ? value : null))
    .nullable()
    .optional();

export const analyticsEventSchema = z.object({
  anonymousId: z.string().trim().min(8).max(160),
  clientEventId: z.string().trim().min(8).max(160),
  environment: z.string().trim().min(1).max(40),
  eventName: analyticsEventNameSchema,
  occurredAt: z.string().datetime(),
  properties: analyticsPropertiesSchema,
  routePath: nullableTrimmedStringSchema(2048),
  sessionId: z.string().trim().min(8).max(160),
});

export const analyticsEventsBatchSchema = z.object({
  events: z.array(analyticsEventSchema).min(1).max(MAX_ANALYTICS_BATCH_SIZE),
});

export type AnalyticsEventInput = z.infer<typeof analyticsEventSchema>;
export type AnalyticsEventsBatchInput = z.infer<
  typeof analyticsEventsBatchSchema
>;
