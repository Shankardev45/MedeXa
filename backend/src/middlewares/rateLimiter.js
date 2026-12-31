import { rateLimit } from "express-rate-limit";
import { AppError } from "../utils/AppError.js";
export const limit = (n) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res, next) =>
      next(new AppError(429, "Too many requests. Try again later.")),
  });
