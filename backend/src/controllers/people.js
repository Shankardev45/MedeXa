import {
  Patient,
  Provider,
  MedicalRecord,
  Vital,
  Consent,
  providers,
} from "../models/index.js";
import { list, search } from "../middlewares/validate.js";
import { guard } from "../middlewares/consentGuard.js";
import { active } from "../services/consentService.js";
import { log, append } from "../services/auditService.js";
import { createAccount } from "../services/authService.js";
import { generate } from "../services/qrService.js";
import { tx } from "../config/db.js";
import { found, check } from "../utils/AppError.js";
export async function patients(req, res) {
  const filter = search(req.q, ["name", "abha_id"]);
  if (req.provider)
    filter.$and = [
      {
        $or: [
          { registered_by: req.provider.id },
          {
            _id: {
              $in: await Consent.distinct("patient", active(req.provider.id)),
            },
          },
        ],
      },
    ];
  res.json(
    await list(Patient, filter, req.q, req.provider ? "name" : "-qr_key"),
  );
}
export async function me(req, res) {
  const patient = req.patient.id;
  const [records, latest_vital, active_consents] = await Promise.all([
    MedicalRecord.countDocuments({ patient }),
    Vital.findOne({ patient }).sort({ date: -1 }),
    Consent.countDocuments({
      patient,
      status: "approved",
      expires_at: { $gt: new Date() },
    }),
  ]);
  res.json({
    ...req.patient.toJSON(),
    summary: { records, latest_vital, active_consents },
  });
}
export async function patient(req, res) {
  if (req.user.role !== "admin")
    await guard(req, req.params.id, "Full Records");
  const p = found(await Patient.findById(req.params.id));
  await log("PATIENT_READ", req.user.id, p.id);
  res.json(p);
}
export async function update(req, res) {
  const profile = req.patient || req.provider;
  res.json(
    await tx(async () => {
      if (req.provider && req.body.registration_number !== undefined) {
        const current = await Provider.findById(profile.id);
        check(current && !current.is_verified, 403, "Verified registration is locked");
      }
      const row = await profile.constructor.findByIdAndUpdate(
        profile.id,
        { $set: req.body },
        { returnDocument: "after", runValidators: true },
      );
      await append("PROFILE_UPDATE", req.user.id, profile.id);
      return row;
    }),
  );
}
const directory =
  "name role specialization hospital clinic_name qualification is_verified";
export async function doctors(req, res) {
  const admin = req.user.role === "admin";
  const filter = {
    ...search(req.q, ["name", "specialization", "hospital"]),
    ...(!admin ? { is_verified: true } : {}),
    ...(providers.includes(req.q.role) ? { role: req.q.role } : {}),
  };
  if (admin && req.q.status) filter.is_verified = req.q.status === "verified";
  res.json(await list(Provider, filter, req.q, admin ? "-__v" : directory));
}
export async function doctor(req, res) {
  const admin = req.user.role === "admin";
  res.json(
    found(
      await Provider.findOne({
        _id: req.params.id,
        ...(admin ? {} : { is_verified: true }),
      }).select(admin ? "-__v" : directory),
    ),
  );
}
export async function register(req, res) {
  const { profile } = await tx(() =>
    createAccount(
      req.body.identifier,
      "patient",
      req.body,
      undefined,
      req.provider.id,
    ),
  );
  res.status(201).json({ ...profile.toJSON(), ...(await generate(profile)) });
}
export async function verify(req, res) {
  res.json(
    await tx(async () => {
      const p = found(
        await Provider.findByIdAndUpdate(
          req.params.id,
          { is_verified: true },
          { returnDocument: "after" },
        ),
      );
      await append("PROVIDER_VERIFIED", req.user.id, p.id);
      return p;
    }),
  );
}
