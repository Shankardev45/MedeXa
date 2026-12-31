import { Consent, Patient } from "../models/index.js";
import { tx } from "../config/db.js";
import { append } from "./auditService.js";
import { found, check } from "../utils/AppError.js";
export const scopes = [
  "Full Records",
  "Records",
  "Vitals",
  "Allergies",
  "Reminders",
];
export const active = (provider, scope) => ({
  provider,
  status: "approved",
  expires_at: { $gt: new Date() },
  ...(scope ? { scope: { $in: ["Full Records", scope] } } : {}),
});
export async function expire(filter = {}) {
  const now = new Date();
  for await (const c of Consent.find({
    ...filter,
    status: "approved",
    expires_at: { $lte: now },
  })
    .select("_id")
    .cursor()) {
    await tx(async () => {
      const row = await Consent.findOneAndUpdate(
        { _id: c.id, status: "approved", expires_at: { $lte: now } },
        { status: "expired" },
      );
      if (row) await append("CONSENT_EXPIRED", "system", row.id);
    });
  }
}
export async function request(req) {
  const { patient, scope } = req.body;
  await expire({ patient, provider: req.provider.id });
  return tx(async () => {
    found(await Patient.exists({ _id: patient }));
    const c = await Consent.create({
      patient,
      provider: req.provider.id,
      scope,
    });
    await append("CONSENT_REQUEST", req.user.id, c.id);
    return c;
  });
}
export async function change(req) {
  const { status, expires_at } = req.body;
  return tx(async () => {
    const c = found(
      await Consent.findOne({ _id: req.params.id, patient: req.patient.id }),
    );
    check(
      c.status === "pending"
        ? ["denied", "approved"].includes(status)
        : c.status === "approved" && ["expired", "revoked"].includes(status),
      409,
      "Invalid consent transition",
    );
    if (status === "approved") {
      c.expires_at = expires_at || new Date(Date.now() + 86400000);
      check(c.expires_at > new Date(), 400, "Expiry must be in the future");
    } else c.expires_at = new Date();
    c.status = status;
    await c.save();
    await append("CONSENT_" + status.toUpperCase(), req.user.id, c.id);
    return c;
  });
}
