import type { Request } from "express";
import { ForbiddenRequestError } from "../../shared/http/errors.js";

const BETA_WAITLIST_APPROVAL_PERMISSIONS = [
  "create:all",
  "commitly:writeall",
];

const readStringArrayClaim = (
  request: Request,
  claimName: string,
): string[] => {
  const claimValue = request.auth?.payload[claimName];

  if (!Array.isArray(claimValue)) {
    return [];
  }

  return claimValue.filter(
    (value): value is string => typeof value === "string",
  );
};

const readScopeClaim = (request: Request): string[] => {
  const scope = request.auth?.payload.scope;

  if (typeof scope !== "string") {
    return [];
  }

  return scope
    .split(/\s+/)
    .map((value) => value.trim())
    .filter(Boolean);
};

export const requireBetaWaitlistApprovalPermission = (
  request: Request,
  allowedEmails: string[],
): void => {
  const grantedPermissions = new Set([
    ...readStringArrayClaim(request, "permissions"),
    ...readScopeClaim(request),
  ]);
  const canApprove = BETA_WAITLIST_APPROVAL_PERMISSIONS.some((permission) =>
    grantedPermissions.has(permission),
  );
  const currentEmail = request.appUser?.email?.trim().toLowerCase() ?? null;
  const canApproveByEmail = Boolean(
    currentEmail && allowedEmails.includes(currentEmail),
  );

  if (!canApprove && !canApproveByEmail) {
    throw new ForbiddenRequestError(
      "This account is not allowed to approve beta waitlist members.",
    );
  }
};
