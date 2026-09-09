import { z } from "zod";

export const betaWaitlistRoleSchema = z.enum([
  "software_engineer",
  "engineering_manager",
  "student",
  "product_manager",
  "other",
]);

export const betaWaitlistExperienceLevelSchema = z.enum([
  "learning",
  "junior",
  "mid",
  "senior",
  "staff_plus",
]);

export const betaWaitlistPrimaryGoalSchema = z.enum([
  "interview_preparation",
  "skill_development",
  "architecture_practice",
  "team_training",
  "other",
]);

export const joinBetaWaitlistBodySchema = z.object({
  role: betaWaitlistRoleSchema,
  experienceLevel: betaWaitlistExperienceLevelSchema,
  primaryGoal: betaWaitlistPrimaryGoalSchema,
});

export const approveBetaWaitlistParamsSchema = z.object({
  userId: z.string().uuid(),
});

export type BetaWaitlistRole = z.infer<typeof betaWaitlistRoleSchema>;
export type BetaWaitlistExperienceLevel = z.infer<
  typeof betaWaitlistExperienceLevelSchema
>;
export type BetaWaitlistPrimaryGoal = z.infer<
  typeof betaWaitlistPrimaryGoalSchema
>;
export type JoinBetaWaitlistInput = z.infer<
  typeof joinBetaWaitlistBodySchema
>;
