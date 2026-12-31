import { Router } from "express";
import { z } from "zod";
import {
  validate,
  identifier,
  password,
  patientFields,
  providerFields,
} from "../middlewares/validate.js";
import { providers } from "../models/index.js";
import { wrap } from "../utils/asyncHandler.js";
import { limit } from "../middlewares/rateLimiter.js";
import * as c from "../controllers/auth.js";
const r = Router(),
  code = { identifier, otp_code: z.coerce.string().regex(/^\d{6}$/) };
r.post("/send-otp", limit(5), validate(z.object({ identifier })), wrap(c.send));
r.post(
  "/login",
  limit(12),
  validate(
    z.object({
      identifier,
      password: z
        .string()
        .min(1)
        .refine((x) => Buffer.byteLength(x) <= 72),
    }),
  ),
  wrap(c.login),
);
r.post(
  "/verify-otp",
  limit(12),
  validate(
    z
      .object({ ...patientFields, ...providerFields, password })
      .partial()
      .extend({
        ...code,
        role: z.enum(["patient", ...providers, "admin"]).optional(),
        intent: z.enum(["login", "register"]).default("login"),
      })
      .refine((b) => b.intent === "login" || (b.role && b.role !== "admin")),
  ),
  wrap(c.verify),
);
r.post(
  "/reset-password",
  limit(6),
  validate(z.object({ ...code, new_password: password })),
  wrap(c.reset),
);
r.post(
  "/refresh",
  limit(30),
  validate(z.object({ refresh: z.string().max(2048) })),
  wrap(c.refresh),
);
export default r;
