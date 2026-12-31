import { AppError } from "../utils/AppError.js";
import { ZodError } from "zod";
import multer from "multer";
import logger from "../config/logger.js";
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let status = 500,
    message = "Internal server error",
    details = [];
  if (err instanceof AppError) {
    status = err.status;
    message = err.message;
    details = err.details;
  } else if (err instanceof ZodError) {
    status = 400;
    message = "Invalid input";
    details = err.issues.map((x) => ({
      field: x.path.join("."),
      code: x.code,
    }));
  } else if (err.code === 11000) {
    status = 409;
    message = "Duplicate entry or active request";
  } else if (err instanceof multer.MulterError || err.status === 413) {
    status = err.status === 413 || err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    message = "Invalid upload or payload size";
  } else if (
    ["CastError", "ValidationError"].includes(err.name) ||
    err.status === 400
  ) {
    status = 400;
    message = "Malformed request";
  }
  if (status >= 500)
    logger.error({ status, requestId: req.requestId }, "Request failed");
  res.status(status).json({ error: message, detail: message, details });
}
