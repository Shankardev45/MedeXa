import express from "express";
import cors from "cors";
import helmet from "helmet";
import hpp from "hpp";
import sanitize from "express-mongo-sanitize";
import { randomUUID } from "node:crypto";
import { env } from "./config/env.js";
import { AppError } from "./utils/AppError.js";
import { limit } from "./middlewares/rateLimiter.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import routes from "./routes/index.js";
const app = express();
app.disable("x-powered-by");
app.disable("strict routing");
app.set("trust proxy", env.TRUST_PROXY_HOPS);
app.set("query parser", "simple");
app.use(helmet(), (req, res, next) => {
  req.requestId = randomUUID();
  res.set({ "Cache-Control": "no-store", "X-Request-ID": req.requestId });
  next();
});
app.use(
  cors({
    origin: (origin, cb) =>
      !origin || env.ALLOWED_ORIGINS.includes(origin)
        ? cb(null, true)
        : cb(new AppError(403, "Origin denied")),
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(limit(180), express.json({ limit: "128kb" }), hpp(), sanitize());
app.use("/api", routes);
app.use(
  (req, res, next) => next(new AppError(404, "Route not found")),
  errorHandler,
);
export default app;
