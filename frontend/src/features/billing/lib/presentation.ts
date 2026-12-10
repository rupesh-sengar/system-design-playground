import type { BillingAccount } from "../api/billingApi";
export const formatAccountDate = (value: string | null | undefined): string => {
  if (!value || Number.isNaN(Date.parse(value))) return "Not scheduled";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
};
export const getUsageReset = (
  usage: BillingAccount["usage"]["monthlyAi"],
): string => {
  if (usage.periodEnd) return formatAccountDate(usage.periodEnd);
  const start = new Date(usage.periodStart);
  return formatAccountDate(
    new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1),
    ).toISOString(),
  );
};
export const getAccountPlanLabel = (account?: BillingAccount): string => {
  if (!account) return "Unavailable";
  const tier = account.plan.tier[0].toUpperCase() + account.plan.tier.slice(1);
  return tier;
};
