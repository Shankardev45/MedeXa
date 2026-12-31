import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { wrap } from "../utils/asyncHandler.js";
import { auth } from "../middlewares/auth.js";
import { optionalAuth } from "../middlewares/optionalAuth.js";
import { allow, verified } from "../middlewares/rbac.js";
import { limit } from "../middlewares/rateLimiter.js";
import { validate, id, query } from "../middlewares/validate.js";
import { providers } from "../models/index.js";
import { scopes } from "../services/consentService.js";
import * as c from "../controllers/special.js";
import authentication from "./auth.js";
import people from "./people.js";
import clinical from "./clinical.js";
const r = Router(),
  provider = allow(...providers),
  patient = allow("patient"),
  admin = allow("admin");
r.get("/health", (req, res) => {
  const ok = mongoose.connection.readyState === 1;
  res
    .status(ok ? 200 : 503)
    .json({
      status: ok ? "ok" : "unavailable",
      mongodb: ok ? "connected" : "disconnected",
      uptime: process.uptime(),
    });
});
r.use("/auth", authentication);
const message = z.string().trim().min(1).max(2000);
r.post(
  "/chat",
  limit(15),
  optionalAuth,
  validate(
    z.object({
      message,
      history: z
        .array(
          z.object({
            role: z.enum(["assistant", "user", "model", "bot"]),
            content: message.optional(),
            text: message.optional(),
          }),
        )
        .max(20)
        .default([]),
    }),
  ),
  wrap(c.chat),
);
r.use(auth, (req, res, next) => {
  req.q = query.parse(req.query);
  next();
});
for (const router of [people, clinical, r])
  router.param("id", (req, res, next, value) => {
    req.params.id = id.parse(value);
    next();
  });
r.use(people);
r.use(verified);
r.get("/audit-logs", admin, wrap(c.audit));
r.get("/dashboard/admin", admin, wrap(c.admin));
r.get("/dashboard/doctor", provider, wrap(c.doctor));
r.use(allow("patient", ...providers));
r.use(clinical);
r.get("/consents", wrap(c.consentList));
r.post(
  "/consents",
  provider,
  validate(
    z.object({ patient: id, scope: z.enum(scopes).default("Full Records") }),
  ),
  wrap(c.request),
);
r.patch(
  "/consents/:id/update_status",
  patient,
  validate(
    z.object({
      status: z.enum(["approved", "denied", "revoked", "expired"]),
      expires_at: z.iso
        .datetime({ offset: true })
        .pipe(z.coerce.date())
        .nullish(),
    }),
  ),
  wrap(c.update),
);
r.get("/generate-qr", patient, wrap(c.generate));
r.post(
  "/lookup-qr",
  limit(20),
  provider,
  validate(z.object({ qr_value: z.string().max(256) })),
  wrap(c.lookup),
);
r.get("/ai-summary", limit(20), wrap(c.summary));
r.get("/advanced-ai", provider, wrap(c.advanced));
export default r;
