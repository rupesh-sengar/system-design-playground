import { Router } from "express";

// Old clients receive a clear response without creating users, applications,
// grants, or email jobs. Existing grants remain readable by billing.
export const createBetaRouter = (): Router => {
  const router = Router();
  router.use((_request, response) => {
    response.status(410).json({
      code: "BETA_RETIRED",
      error: "The waitlist has closed. Sign up to start practicing, or visit pricing to choose a plan.",
    });
  });
  return router;
};
