import { Router } from "express";
import { z } from "zod";
import * as c from "../controllers/people.js";
import { wrap } from "../utils/asyncHandler.js";
import {
  validate,
  patientFields,
  providerFields,
  identifier,
} from "../middlewares/validate.js";
import { allow, verified } from "../middlewares/rbac.js";
import { providers } from "../models/index.js";
const r = Router(),
  patient = allow("patient"),
  provider = allow(...providers);
r.get(
  "/patients",
  allow("doctor", "clinic", "admin"),
  verified,
  wrap(c.patients),
);
r.get("/patients/me", patient, wrap(c.me));
r.patch(
  "/patients/me",
  patient,
  validate(z.strictObject(patientFields).partial()),
  wrap(c.update),
);
r.get("/patients/:id", verified, wrap(c.patient));
r.get("/doctors", wrap(c.doctors));
r.get("/doctors/me", provider, (req, res) => res.json(req.provider));
r.patch(
  "/doctors/me",
  provider,
  validate(
    z
      .strictObject(providerFields)
      .omit({

        name: true,
        qualification: true,
        specialization: true,
      })
      .partial(),
  ),
  wrap(c.update),
);
r.get("/doctors/patients", provider, verified, wrap(c.patients));
r.post("/doctors/:id/verify", allow("admin"), wrap(c.verify));
r.get("/doctors/:id", wrap(c.doctor));
r.post(
  "/register-patient",
  provider,
  verified,
  validate(
    z
      .object(patientFields)
      .partial()
      .required({ name: true })
      .extend({
        identifier: identifier.optional(),
        email: identifier.optional(),
        phone: identifier.optional(),
      })
      .transform((b) => ({
        ...b,
        identifier: b.identifier || b.phone || b.email,
      }))
      .refine((b) => !!b.identifier),
  ),
  wrap(c.register),
);
export default r;
