import { Router } from "express";
import { z } from "zod";
import { MedicalRecord, Vital, Reminder, Allergy } from "../models/index.js";
import { handlers, download } from "../controllers/clinical.js";
import { validate, id, short } from "../middlewares/validate.js";
import { allow } from "../middlewares/rbac.js";
import { upload, inspect } from "../middlewares/upload.js";
import { wrap } from "../utils/asyncHandler.js";
const r = Router(),
  text = z.string().max(16000),
  number = z.coerce.number().finite();
const base = z
  .object({
    patient: id,
    date: z.coerce.date(),
    description: text,
    notes: text,
  })
  .partial();
function resource(path, Model, scope, schema, keys, del = false) {
  const h = handlers(Model, scope, keys);
  r.get(path, wrap(h.get));
  r.post(
    path,
    ...(Model === MedicalRecord ? [upload, inspect] : []),
    validate(schema),
    wrap(h.create),
  );
  if (del) r.delete(path + "/:id", allow("patient"), wrap(h.remove));
}
resource(
  "/records",
  MedicalRecord,
  "Records",
  base
    .extend({
      type: short.default("Other"),
      title: short.default("Medical record"),
      diagnosis: text.optional(),
      prescription: text.optional(),
    })
    .strict(),
  ["title", "description", "diagnosis", "notes", "type"],
);
resource(
  "/vitals",
  Vital,
  "Vitals",
  base
    .extend({
      blood_pressure: short,
      systolic: number,
      diastolic: number,
      heart_rate: number,
      temperature: number,
      weight: number,
      height: number,
      spo2: number.min(0).max(100),
      blood_sugar: number,
      type: short,
      value: z.union([number, short]),
      unit: short,
    })
    .partial()
    .strict()
    .refine((v) =>
      [
        "blood_pressure",
        "systolic",
        "diastolic",
        "heart_rate",
        "temperature",
        "weight",
        "height",
        "spo2",
        "blood_sugar",
        "value",
      ].some((k) => v[k] != null),
    ),
  ["type", "notes"],
);
resource(
  "/allergies",
  Allergy,
  "Allergies",
  base
    .extend({ name: short, allergen: short, reaction: short, severity: short })
    .partial()
    .strict()
    .refine((b) => b.name || b.allergen),
  ["allergen", "name", "reaction"],
  true,
);
resource(
  "/reminders",
  Reminder,
  "Reminders",
  base
    .extend({
      title: short,
      medication: short,
      dosage: short,
      frequency: short,
      time: short,
      remind_at: z.coerce.date(),
    })
    .partial()
    .strict()
    .refine((b) => b.title || b.medication),
  ["title", "medication"],
  true,
);
r.get("/records/:id/file", wrap(download));
export default r;
