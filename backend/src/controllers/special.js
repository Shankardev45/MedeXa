import {
  Consent,
  MedicalRecord,
  User,
  Patient,
  Provider,
  AuditLog,
  Allergy,
  Vital,
} from "../models/index.js";
import { list } from "../middlewares/validate.js";
import { guard } from "../middlewares/consentGuard.js";
import * as consents from "../services/consentService.js";
import * as qr from "../services/qrService.js";
import * as ai from "../services/aiService.js";
import { log } from "../services/auditService.js";
export async function consentList(req, res) {
  await consents.expire(
    req.patient ? { patient: req.patient.id } : { provider: req.provider.id },
  );
  const filter = {};
  for (const k of ["patient", "provider", "status"])
    if (req.q[k]) filter[k] = req.q[k];
  if (req.patient) filter.patient = req.patient.id;
  else filter.provider = req.provider.id;
  const data = await list(Consent, filter, req.q);
  const p = await Patient.find({
    _id: { $in: data.results.map((x) => x.patient) },
  }).select("name");
  const d = await Provider.find({
    _id: { $in: data.results.map((x) => x.provider) },
  }).select("name");
  data.results = data.results.map((x) => ({
    ...x.toJSON(),
    patient_name: p.find((y) => y._id.equals(x.patient))?.name,
    provider_name: d.find((y) => y._id.equals(x.provider))?.name,
  }));
  res.json(data);
}
export async function request(req, res) {
  res.status(201).json(await consents.request(req));
}
export async function update(req, res) {
  res.json(await consents.change(req));
}
export async function generate(req, res) {
  res.json(await qr.generate(req.patient));
}
export async function lookup(req, res) {
  const p = await qr.lookup(req.body.qr_value);
  const grants = await Consent.find({
    ...consents.active(req.provider.id),
    patient: p.id,
  });
  const authorized = grants.some((x) =>
    ["Records", "Full Records"].includes(x.scope),
  );
  const status = grants.length
    ? "approved"
    : (
        await Consent.findOne({
          patient: p.id,
          provider: req.provider.id,
        }).sort({ createdAt: -1 })
      )?.status || "none";
  await log("QR_SCAN", req.user.id, p.id);
  const records = authorized
    ? await MedicalRecord.find({ patient: p.id }).sort({ date: -1 }).limit(50)
    : [];
  res.json({
    patient: grants.some((g) => g.scope === "Full Records")
      ? p
      : { id: p.id, name: p.name },
    consent_status:
      status === "approved" && !grants.length ? "expired" : status,
    has_consent: authorized,
    records,
  });
}
export async function summary(req, res) {
  const patient = await guard(req, req.q.patient, "Full Records");
  await log("AI_SUMMARY", req.user.id, patient);
  res.json(await ai.summary(patient));
}
export async function chat(req, res) {
  if (req.patient) await log("CHAT_CONTEXT", req.user.id, req.patient.id);
  res.json(await ai.chat(req.body, req.patient?.id));
}
export async function advanced(req, res) {
  const ids = await Consent.distinct(
    "patient",
    consents.active(req.provider.id, "Full Records"),
  );
  const filter = { patient: { $in: ids } };
  const [allergies, vitals] = await Promise.all([
    Allergy.distinct("patient", filter),
    Vital.distinct("patient", filter),
  ]);
  await log("ANALYTICS", req.user.id, req.provider.id);
  res.json({
    total_patients: ids.length,
    risk_indicators: {
      patients_with_allergies: allergies.length,
      patients_without_vitals: ids.length - vitals.length,
    },
    insights: [
      "Review documented allergies and missing vital histories with each patient.",
    ],
  });
}
export async function doctor(req, res) {
  const provider = req.provider.id;
  const ids = await Consent.distinct("patient", consents.active(provider));
  const [patient_count, records_added, active_consents, recent_activity] =
    await Promise.all([
      Patient.countDocuments({
        $or: [{ registered_by: provider }, { _id: { $in: ids } }],
      }),
      MedicalRecord.countDocuments({ provider }),
      Consent.countDocuments(consents.active(provider)),
      AuditLog.find({ actor: req.user.id })
        .sort({ seq: -1 })
        .limit(10)
        .select("action timestamp"),
    ]);
  res.json({ patient_count, records_added, active_consents, recent_activity });
}
export async function audit(req, res) {
  const filter = req.q.action ? { action: req.q.action } : {};
  if (req.q.date)
    filter.createdAt = {
      $gte: new Date(req.q.date),
      $lt: new Date(Date.parse(req.q.date) + 86400000),
    };
  res.json(await list(AuditLog, filter, req.q));
}
const daily = (Model) =>
  Model.aggregate([
    { $match: { createdAt: { $gte: new Date(Date.now() - 30 * 86400000) } } },
    {
      $group: {
        _id: { $dateToString: { date: "$createdAt", format: "%Y-%m-%d" } },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);
export async function admin(req, res) {
  const [
    total_users,
    total_patients,
    verified_providers,
    pending_providers,
    total_records,
    total_consents,
    audit_events,
    records,
    patients,
  ] = await Promise.all([
    User.countDocuments(),
    Patient.countDocuments(),
    Provider.countDocuments({ is_verified: true }),
    Provider.countDocuments({ is_verified: false }),
    MedicalRecord.countDocuments(),
    Consent.countDocuments(),
    AuditLog.countDocuments(),
    daily(MedicalRecord),
    daily(Patient),
  ]);
  res.json({
    total_users,
    total_patients,
    verified_providers,
    pending_providers,
    total_providers: verified_providers + pending_providers,
    total_records,
    total_consents,
    audit_events,
    analytics: { records, patients },
  });
}
