import mongoose from "mongoose";
import { connect, tx } from "./config/db.js";
import { env } from "./config/env.js";
import { createAccount, hashPassword } from "./services/authService.js";
import { User, Vital, MedicalRecord, Consent } from "./models/index.js";
import { append } from "./services/auditService.js";
import { password, identifier } from "./middlewares/validate.js";
const adminOnly = process.argv.includes("--admin-only");
if (!adminOnly && env.NODE_ENV === "production")
  throw Error("Sample data disabled");
try {
  const hash = await hashPassword(
    password.parse(adminOnly ? env.ADMIN_PASSWORD : env.SEED_PASSWORD),
  );
  const email = adminOnly
    ? identifier.parse(env.ADMIN_EMAIL)
    : "admin@example.test";
  await connect();
  await tx(async () => {
    if (await User.exists({ identifier: email }))
      throw Error("Account already exists");
    const { user } = await createAccount(email, "admin", {}, hash);
    if (adminOnly) return;
    const { profile: d } = await createAccount(
      "doctor@example.test",
      "doctor",
      { name: "Dr Demo", specialization: "General medicine" },
      hash,
    );
    d.is_verified = true;
    await d.save();
    const { profile: p } = await createAccount(
      "patient@example.test",
      "patient",
      { name: "Sample Patient" },
      hash,
      d.id,
    );
    const pair = { patient: p.id, provider: d.id };
    await Consent.create({
      ...pair,
      status: "approved",
      scope: "Full Records",
      expires_at: new Date(Date.now() + 86400000),
    });
    await Vital.create({ ...pair, created_by: d.user, heart_rate: 72 });
    await MedicalRecord.create({
      ...pair,
      created_by: d.user,
      type: "Visit",
      title: "Demo visit",
    });
    await append("SEED", user.id, p.id);
  });
  console.log("Seed complete");
} catch {
  console.error(
    "Seed failed. Check credentials, existing users and database configuration.",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
