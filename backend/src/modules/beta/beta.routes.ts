import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import type { AppConfig } from "../../config/env.js";
import {
  BadRequestError,
  ServiceUnavailableError,
} from "../../shared/http/errors.js";
import type { BillingAccessService } from "../billing/entitlements.js";
import { requireCurrentAppUser } from "../persistence/current-app-user.middleware.js";
import { requireBetaWaitlistApprovalPermission } from "./beta-permissions.js";
import type { BetaWaitlistRepository } from "./beta.repository.js";
import {
  approveBetaWaitlistParamsSchema,
  joinBetaWaitlistBodySchema,
} from "./contracts.js";

interface CreateBetaRouterOptions {
  betaWaitlistRepository: BetaWaitlistRepository;
  billingAccessService: BillingAccessService;
  config: AppConfig;
}

const createAsyncHandler =
  (
    handler: (
      request: Request,
      response: Response,
      next: NextFunction,
    ) => Promise<void>,
  ) =>
  async (
    request: Request,
    response: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      await handler(request, response, next);
    } catch (error) {
      next(error);
    }
  };

export const createBetaRouter = ({
  betaWaitlistRepository,
  billingAccessService,
  config,
}: CreateBetaRouterOptions): Router => {
  const router = Router();

  router.get(
    "/waitlist/me",
    createAsyncHandler(async (request, response) => {
      const appUser = requireCurrentAppUser(request);
      const account = await billingAccessService.getAccountState(appUser.id);

      response.json({
        data: {
          account,
          membership: account.betaAccess,
        },
      });
    }),
  );

  router.post(
    "/waitlist",
    createAsyncHandler(async (request, response) => {
      if (!config.beta.isWaitlistEnabled) {
        throw new ServiceUnavailableError(
          "The beta waitlist is not accepting new members right now.",
        );
      }

      const appUser = requireCurrentAppUser(request);
      const input = joinBetaWaitlistBodySchema.parse(request.body);
      const joinResult = await betaWaitlistRepository.join(appUser.id, input);
      const account = await billingAccessService.getAccountState(appUser.id);

      response.status(joinResult.created ? 201 : 200).json({
        data: {
          account,
          membership: account.betaAccess ?? joinResult.membership,
        },
      });
    }),
  );

  router.get(
    "/waitlist/applications",
    createAsyncHandler(async (request, response) => {
      requireCurrentAppUser(request);
      requireBetaWaitlistApprovalPermission(
        request,
        config.beta.approverEmails,
      );
      const applications =
        await betaWaitlistRepository.listAdminApplications();

      response.json({
        data: {
          applications,
        },
      });
    }),
  );

  router.post(
    "/waitlist/:userId/approve",
    createAsyncHandler(async (request, response) => {
      const approver = requireCurrentAppUser(request);
      requireBetaWaitlistApprovalPermission(
        request,
        config.beta.approverEmails,
      );
      const { userId } = approveBetaWaitlistParamsSchema.parse(request.params);
      const approvedMembership = await betaWaitlistRepository.approve({
        approvedByUserId: approver.id,
        plusAccessDays: config.beta.plusAccessDays,
        userId,
      });

      if (!approvedMembership) {
        throw new BadRequestError(
          "The requested beta waitlist membership does not exist.",
        );
      }

      if (approvedMembership.status === "revoked") {
        throw new BadRequestError(
          "A revoked beta waitlist membership cannot be approved.",
        );
      }

      const account = await billingAccessService.getAccountState(userId);

      response.json({
        data: {
          account,
          membership: account.betaAccess ?? approvedMembership,
        },
      });
    }),
  );

  router.post(
    "/waitlist/:userId/revoke",
    createAsyncHandler(async (request, response) => {
      const revoker = requireCurrentAppUser(request);
      requireBetaWaitlistApprovalPermission(
        request,
        config.beta.approverEmails,
      );
      const { userId } = approveBetaWaitlistParamsSchema.parse(request.params);
      const revokedMembership = await betaWaitlistRepository.revoke({
        revokedByUserId: revoker.id,
        userId,
      });

      if (!revokedMembership) {
        throw new BadRequestError(
          "The requested beta waitlist membership does not exist.",
        );
      }

      if (revokedMembership.status === "pending") {
        throw new BadRequestError(
          "Beta access cannot be revoked before the application is approved.",
        );
      }

      const account = await billingAccessService.getAccountState(userId);

      response.json({
        data: {
          account,
          membership: account.betaAccess ?? revokedMembership,
        },
      });
    }),
  );

  return router;
};
