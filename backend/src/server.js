import mongoose from "mongoose";
import app from "./app.js";
import { connect } from "./config/db.js";
import { env } from "./config/env.js";
import logger from "./config/logger.js";
import { expire } from "./services/consentService.js";
try {
  await connect();
  const server = app.listen(env.PORT, () =>
    logger.info({ port: env.PORT }, "HealthChain listening"),
  );
  const timer = setInterval(
    () => expire().catch(() => logger.error("Expiry job failed")),
    60000,
  );
  function shutdown() {
    clearInterval(timer);
    setTimeout(() => process.exit(1), 25000).unref();
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  }
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, shutdown);
} catch {
  logger.fatal("Startup failed. Check database, replica set and indexes.");
  process.exit(1);
}
