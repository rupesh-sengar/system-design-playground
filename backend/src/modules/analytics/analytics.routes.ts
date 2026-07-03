import { Router, type NextFunction, type Request, type Response } from "express";
import { analyticsEventsBatchSchema } from "./contracts.js";
import type { AnalyticsEventRepository } from "./analytics.repository.js";

interface CreateAnalyticsRouterOptions {
  analyticsEventRepository: AnalyticsEventRepository;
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

const readHeader = (
  request: Request,
  headerName: string,
  maxLength: number,
): string | null => {
  const headerValue = request.get(headerName)?.trim();

  if (!headerValue) {
    return null;
  }

  return headerValue.slice(0, maxLength);
};

export const createAnalyticsRouter = ({
  analyticsEventRepository,
}: CreateAnalyticsRouterOptions): Router => {
  const router = Router();

  router.post(
    "/events",
    createAsyncHandler(async (request, response) => {
      const input = analyticsEventsBatchSchema.parse(request.body);
      const browserContext = {
        acceptLanguage: readHeader(request, "accept-language", 200),
        userAgent: readHeader(request, "user-agent", 600),
      };
      const insertedCount = await analyticsEventRepository.createMany(
        input.events.map((event) => ({
          ...event,
          browserContext,
        })),
      );

      response.status(202).json({
        data: {
          accepted: input.events.length,
          inserted: insertedCount,
        },
      });
    }),
  );

  return router;
};
