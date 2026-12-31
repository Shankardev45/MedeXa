import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
let rs, app, dir, p, d, a, patient, doc, consent;
const secret = () => randomBytes(32).toString("hex");
const password = secret();
const call = (method, path, token) =>
  request(app)[method]("/api/" + path)
    .set("Authorization", token ? "Bearer " + token : "");
async function login(role) {
  return (
    await call("post", "auth/login/")
      .send({ identifier: role + "@example.test", password })
      .expect(200)
  ).body;
}
before(async () => {
  rs = await MongoMemoryReplSet.create({
    binary: { version: "8.3.16" },
    replSet: { count: 1 },
  });
  Object.assign(process.env, {
    NODE_ENV: "test",
    MONGODB_URI: rs.getUri("hc_test"),
    JWT_ACCESS_SECRET: secret(),
    JWT_REFRESH_SECRET: secret(),
    QR_SIGNING_SECRET: secret(),
    ALLOWED_ORIGINS: "http://localhost:5173",
    TRUST_PROXY_HOPS: "0",
    SEED_PASSWORD: password,
    SMTP_HOST: "",
    TWILIO_SID: "",
    S3_BUCKET: "",
    ENABLE_EXTERNAL_AI: "false",
  });
  await promisify(execFile)(process.execPath, ["src/seed.js"], {
    env: process.env,
  });
  dir = await mkdtemp(join(tmpdir(), "hc-"));
  process.chdir(dir);
  app = (await import("../src/app.js")).default;
  await (await import("../src/config/db.js")).connect();
  p = (await login("patient")).access;
  d = (await login("doctor")).access;
  a = (await login("admin")).access;
  patient = (await call("get", "patients/me/", p).expect(200)).body.id;
  doc = (await call("get", "doctors/me", d).expect(200)).body.id;
  consent = (await call("get", "consents/", p).expect(200)).body.results[0].id;
});
after(async () => {
  await mongoose.disconnect();
  await rs?.stop();
  if (dir) {
    process.chdir(tmpdir());
    await rm(dir, { recursive: true, force: true });
  }
});
test("React client uses real HTTP against the seeded API", async () => {
  const { readFile } = await import("node:fs/promises");
  const { once } = await import("node:events");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const url = "http://127.0.0.1:" + server.address().port + "/api";
    const client = await readFile(
      new URL("../../frontend/src/api.js", import.meta.url),
      "utf8",
    );
    const setup =
      "const store=new Map(),localStorage={removeItem:k=>store.delete(k)},sessionStorage={...localStorage,getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};";
    const api = await import(
      "data:text/javascript;base64," +
        Buffer.from(
          setup +
            client.replace("import.meta.env.VITE_API_URL", JSON.stringify(url)),
        ).toString("base64")
    );
    await api.authApi.loginWithPassword("patient@example.test", password);
    assert.equal((await api.patientApi.getMe()).id, patient);
    assert.equal((await api.doctorApi.getAll()).length, 1);
    assert.ok((await api.vitalsApi.getAll()).length);
    assert.ok((await api.consentsApi.getAll()).length);
    assert.ok((await api.recordsApi.getAll()).count);
    assert.ok((await api.specialApi.chat("QR")).reply);
    const { qr_value } = await api.specialApi.getQR();
    api.authApi.logout();
    await api.authApi.loginWithPassword("doctor@example.test", password);
    assert.ok((await api.specialApi.lookupByQR(qr_value)).has_consent);
    assert.ok((await api.doctorApi.getStats()).patient_count);
    api.authApi.logout();
    await api.authApi.loginWithPassword("admin@example.test", password);
    assert.ok((await api.auditApi.getAll()).length);
    assert.ok((await api.adminApi.getStats()).total_patients);
  } finally {
    server.close();
  }
});
test("health, CORS, input errors and public chat", async () => {
  await call("get", "health/").expect(200);
  await call("get", "health").set("Origin", "https://bad.test").expect(403);
  await call("get", "patients/me").expect(401);
  await call("get", "patients/bad", d).expect(400);
  await call("post", "chat").send({ message: "QR" }).expect(200);
  await call("post", "chat", "bad").send({ message: "QR" }).expect(401);
  await call("post", "chat", p)
    .send({ message: "QR", history: [] })
    .expect(200);
});
test("directory, analytics and role boundaries", async () => {
  for (const [path, token] of [
    ["patients", d],
    ["doctors", p],
    ["doctors/patients/", d],
    ["patients/" + patient, d],
    ["doctors/" + doc, p],
    ["dashboard/doctor", d],
    ["dashboard/admin", a],
    ["advanced-ai", d],
    ["ai-summary", p],
    ["audit-logs", a],
  ])
    await call("get", path, token).expect(200);
  await call("get", "patients", p).expect(403);
  await call("get", "records", a).expect(403);
  await call("get", "audit-logs", d).expect(403);
  await call("patch", "doctors/me", d).send({ is_verified: true }).expect(400);
  await call("patch", "doctors/me", d).send({ registration_number: "changed" }).expect(403);
  await call("patch", "patients/me", p).send({ blood_group: "A+" }).expect(200);
  await call("patch", "doctors/me", d)
    .send({ hospital: "Example" })
    .expect(200);
  await call("post", "register-patient", d)
    .send({ name: "Test", phone: "9000000001" })
    .expect(201);
});
test("rotation permits one concurrent redemption", async () => {
  const { refresh } = await login("doctor");
  const results = await Promise.all(
    [1, 2].map(() => call("post", "auth/refresh").send({ refresh })),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
});
test("OTP, provider approval, reset and invalidation", async () => {
  const { send } = await import("../src/services/otpService.js");
  const identifier = "lab@example.test",
    otp_code = await send(identifier);
  await call("post", "auth/send-otp").send({ identifier }).expect(429);
  await call("post", "auth/verify-otp")
    .send({ identifier, otp_code, role: "admin", intent: "register" })
    .expect(400);
  const body = {
    identifier,
    otp_code,
    role: "lab",
    intent: "register",
    name: "Lab",
  };
  const { access, refresh } = (
    await call("post", "auth/verify-otp").send(body).expect(200)
  ).body;
  await call("post", "auth/verify-otp").send(body).expect(400);
  await call("get", "records", access).expect(403);
  const { id } = (await call("get", "doctors/me", access).expect(200)).body;
  await call("post", "doctors/" + id + "/verify", d).expect(403);
  await call("post", "doctors/" + id + "/verify", a).expect(200);
  await call("get", "records?patient=" + patient, access).expect(403);
  await (
    await import("../src/models/index.js")
  ).Otp.updateOne({ identifier }, { sentAt: new Date(0) });
  await call("post", "auth/reset-password")
    .send({
      identifier,
      otp_code: await send(identifier),
      new_password: password,
    })
    .expect(200);
  await call("get", "doctors/me", access).expect(401);
  await call("post", "auth/refresh").send({ refresh }).expect(401);
});
test("vitals, allergies, reminders and parallel audit writes", async () => {
  await Promise.all(
    [
      ["vitals", { heart_rate: 74 }],
      ["allergies", { allergen: "Demo" }],
      ["reminders", { title: "Example" }],
    ].map(async ([path, body]) => {
      const { id } = (await call("post", path, p).send(body).expect(201)).body;
      await call("get", path, d).expect(200);
      if (path !== "vitals")
        await call("delete", path + "/" + id, p).expect(200);
    }),
  );
});
test("QR, uploads, revocation, scope enforcement and expiry", async () => {
  const { qr_value, qr_code } = (
    await call("get", "generate-qr", p).expect(200)
  ).body;
  assert.match(qr_code, /^data:image\/png/);
  const scan = () => call("post", "lookup-qr/", d).send({ qr_value });
  assert.ok((await scan().expect(200)).body.records.length);
  await call("post", "lookup-qr", d)
    .send({ qr_value: qr_value + "x" })
    .expect(400);
  await call("post", "records", d)
    .send({ patient, type: "Lab", title: "Demo" })
    .expect(201);
  await call("get", "records/?type=Lab&search=Demo&page=1&limit=1", p)
    .expect(200)
    .expect((r) => assert.equal(r.body.count, 1));
  const upload = (data) =>
    call("post", "records/", d)
      .field("patient", patient)
      .attach("file", Buffer.from(data), "demo.pdf");
  await upload("bad").expect(400);
  const { file } = (await upload("%PDF-1.7\n%%EOF").expect(201)).body;
  await request(app)
    .get(file)
    .set("Authorization", "Bearer " + d)
    .expect(200);
  const update = (id, status, expires_at) =>
    call("patch", "consents/" + id + "/update_status", p).send({
      status,
      expires_at,
    });
  await update(consent, "revoked").expect(200);
  await request(app)
    .get(file)
    .set("Authorization", "Bearer " + d)
    .expect(403);
  assert.equal((await scan()).body.records.length, 0);
  const { id } = (
    await call("post", "consents", d)
      .send({ patient, scope: "Vitals" })
      .expect(201)
  ).body;
  await update(id, "approved").expect(200);
  await call("get", "records?patient=" + patient, d).expect(403);
  await call("get", "vitals?patient=" + patient, d).expect(200);
  const { Consent } = await import("../src/models/index.js");
  await Consent.updateOne({ _id: id }, { expires_at: new Date(0) });
  await call("get", "vitals?patient=" + patient, d).expect(403);
  await call("get", "consents", p).expect(200);
  assert.equal((await Consent.findById(id)).status, "expired");
});
test("rate limits and anonymous OTP delivery stay generic", async () => {
  for (let i = 0; i < 4; i++)
    await call("post", "auth/send-otp")
      .send({ identifier: "demo" + i + "@example.test" })
      .expect(200)
      .expect({ message: "Code sent" });
  await call("post", "auth/send-otp")
    .send({ identifier: "more@example.test" })
    .expect(429);
});
test("hash chain detects tampering", async () => {
  const { verify } = await import("../src/services/auditService.js");
  assert.ok((await verify()).seq > 10);
  await assert.rejects(
    mongoose.model("AuditLog").deleteMany({}).exec(),
    /Append-only/,
  );
  await mongoose.connection
    .collection("auditlogs")
    .updateOne({ seq: 1 }, { $set: { action: "tampered" } });
  await assert.rejects(verify);
});



test("registration uses a six-digit email code over authenticated STARTTLS", async t => {
  const { env } = await import("../src/config/env.js");
  const nodemailer = (await import("nodemailer")).default;
  const { send } = await import("../src/services/otpService.js");
  const original = { ...env };
  t.after(() => Object.assign(env, original));
  Object.assign(env, { SMTP_HOST:"smtp-relay.brevo.com", SMTP_PORT:587,
    SMTP_USER:"demo", SMTP_PASS:"dummy", SMTP_FROM:"sender@example.test" });
  let message, options;
  t.mock.method(nodemailer, "createTransport", config => {
    options = config;
    return { sendMail: async data => { message = data; } };
  });
  const identifier = "signup@example.test";
  await send(identifier);
  assert.equal(options.requireTLS, true);
  assert.equal(options.auth.user, "demo");
  assert.equal(message.to, identifier);
  assert.equal(message.from, env.SMTP_FROM);
  const otp_code = message.text.match(/\b\d{6}\b/)[0];
  const result = await call("post","auth/verify-otp").send({
    identifier, otp_code, password, role:"patient", intent:"register", name:"Demo"
  }).expect(200);
  assert.equal(result.body.user.identifier, identifier);
});
