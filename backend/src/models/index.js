import mongoose from "mongoose";
const { Schema } = mongoose;
const ref = (name) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  index: true,
  required: true,
});
const unique = { type: String, unique: true, required: true };
const expiry = { type: Date, required: true, expires: 0 };
const model = (name, fields, indexes = [], options = {}) => {
  const schema = new Schema(fields, {
    timestamps: true,
    strict: "throw",
    toJSON: {
      virtuals: true,
      transform: (_, o) => {
        for (const k of [
          "__v",
          "password",
          "version",
          "qr_key",
          "storage_key",
          "digest",
        ])
          delete o[k];
        return o;
      },
    },
    ...options,
  });
  schema.index({ createdAt: -1 });
  if (name === "AuditLog") {
    schema.pre(
      [
        "updateOne",
        "updateMany",
        "replaceOne",
        "findOneAndUpdate",
        "findOneAndDelete",
        "findOneAndReplace",
        "deleteOne",
        "deleteMany",
        "bulkWrite",
      ],
      function () {
        throw Error("Append-only audit log");
      },
    );
    schema.pre("save", function () {
      if (!this.isNew) throw Error("Append-only audit log");
    });
    schema.pre("deleteOne", { document: true, query: false }, function () {
      throw Error("Append-only audit log");
    });
  }
  for (const spec of indexes) schema.index(...spec);
  return mongoose.model(name, schema);
};
export const providers = ["doctor", "clinic", "lab", "pharma"];
export const User = model("User", {
  identifier: unique,
  role: {
    type: String,
    index: true,
    enum: ["admin", "patient", ...providers],
    required: true,
  },
  password: { type: String, select: false },
  version: { type: Number, default: 0 },
  enabled: { type: Boolean, default: true },
});
const base = {
  user: { ...ref("User"), unique: true },
  name: String,
  phone: String,
  email: String,
  address: String,
  gender: String,
};
export const Patient = model("Patient", {
  ...base,
  abha_id: unique,
  qr_key: unique,
  registered_by: { ...ref("Provider"), required: false },
  date_of_birth: Date,
  age: Number,
  blood_group: String,
  emergency_contact: String,
});
export const Provider = model("Provider", {
  ...base,
  role: { type: String, index: true },
  specialization: String,
  registration_number: String,
  hospital: String,
  clinic_name: String,
  qualification: String,
  is_verified: { type: Boolean, index: true, default: false },
});
const clinical = {
  patient: ref("Patient"),
  provider: { ...ref("Provider"), required: false },
  created_by: ref("User"),
  date: { type: Date, default: Date.now },
  notes: String,
  description: String,
};
export const MedicalRecord = model(
  "MedicalRecord",
  {
    ...clinical,
    type: { type: String, index: true },
    title: String,
    diagnosis: String,
    prescription: String,
    storage_key: String,
    mime: String,
    file: String,
  },
  [[{ patient: 1, date: -1 }]],
);
export const Vital = model("Vital", {
  ...clinical,
  blood_pressure: String,
  systolic: Number,
  diastolic: Number,
  heart_rate: Number,
  temperature: Number,
  weight: Number,
  height: Number,
  spo2: Number,
  blood_sugar: Number,
  value: String,
  type: String,
  unit: String,
});
export const Allergy = model("Allergy", {
  ...clinical,
  name: String,
  allergen: String,
  severity: String,
  reaction: String,
});
export const Reminder = model("Reminder", {
  ...clinical,
  title: String,
  medication: String,
  time: String,
  frequency: String,
  dosage: String,
  remind_at: Date,
});
export const Consent = model(
  "Consent",
  {
    patient: ref("Patient"),
    provider: ref("Provider"),
    scope: String,
    status: {
      type: String,
      index: true,
      default: "pending",
      enum: ["pending", "approved", "denied", "expired", "revoked"],
    },
    expires_at: Date,
  },
  [
    [
      { patient: 1, provider: 1, scope: 1 },
      {
        unique: true,
        partialFilterExpression: { status: { $in: ["approved", "pending"] } },
      },
    ],
  ],
);
export const Otp = model("Otp", {
  identifier: unique,
  digest: String,
  attempts: Number,
  sentAt: Date,
  expiresAt: expiry,
});
export const RefreshToken = model("RefreshToken", {
  user: ref("User"),
  digest: unique,
  expiresAt: expiry,
  revokedAt: Date,
});
export const AuditLog = model(
  "AuditLog",
  Object.fromEntries(
    Object.entries({
      seq: { type: Number, unique: true },
      actor: String,
      target: String,
      action: String,
      timestamp: String,
      prev_hash: String,
      tx_hash: unique,
    }).map(([k, v]) => [
      k,
      {
        ...(typeof v === "object" ? v : { type: v }),
        immutable: true,
        required: true,
      },
    ]),
  ),
  [],
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const ChainHead = mongoose.model(
  "ChainHead",
  new Schema({ _id: String, seq: Number, hash: String }),
);
