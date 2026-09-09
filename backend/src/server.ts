import "dotenv/config";
import { buildApp } from "./app.js";
import { getEnv } from "./config/env.js";
import { PostgresDatabase } from "./database/postgres.js";
import { EmailOutboxRepository } from "./modules/email/email.repository.js";
import { EmailWorker } from "./modules/email/email.worker.js";
import { SmtpEmailSender } from "./modules/email/smtp.sender.js";

const start = async (): Promise<void> => {
  const config = getEnv();
  const database = new PostgresDatabase(config);
  const app = buildApp(config, database);
  const emailWorker = new EmailWorker(
    new EmailOutboxRepository(database), new SmtpEmailSender(config.email),
    config.email, config.frontendBaseUrl,
  );

  if (config.email.enabled) {
    // Fail clearly if delivery is enabled before migration 022 is applied.
    await database.query("select id from email_outbox limit 0");
  }

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const server = app.listen(config.PORT, config.HOST, () => {
      console.info(
        `API server listening on http://${config.HOST}:${config.PORT}`,
      );
      resolve(server);
    });

    server.on("error", reject);
  });
  emailWorker.start();
  let shuttingDown = false;
  const shutdown = (): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    void (async () => {
      await Promise.all([
        new Promise<void>((resolve) => server.close(() => resolve())),
        emailWorker.stop(),
      ]);
      await database.close();
    })().catch(() => {
      console.error("API shutdown failed");
      process.exitCode = 1;
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
};

void (async (): Promise<void> => {
  try {
    await start();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
})();
