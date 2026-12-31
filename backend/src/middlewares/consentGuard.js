import { Consent } from "../models/index.js";
import { active } from "../services/consentService.js";
import { check } from "../utils/AppError.js";
import { id } from "./validate.js";
export async function guard(req, patient, scope, many = false) {
  if (patient) patient = id.parse(patient);
  if (req.patient) {
    check(!patient || patient === req.patient.id, 403, "Own profile only");
    return req.patient.id;
  }
  check(req.provider?.is_verified, 403, "Verified provider required");
  const filter = active(req.provider.id, scope);
  if (!patient && many)
    return { $in: await Consent.distinct("patient", filter) };
  check(patient, 400, "Patient required");
  check(
    await Consent.exists({ ...filter, patient }),
    403,
    "Active consent required",
  );
  return patient;
}
