import { randomInt, createHmac } from "node:crypto";
import nodemailer from "nodemailer";
import { env as e } from "../config/env.js";
import { Otp } from "../models/index.js";
import { check, AppError } from "../utils/AppError.js";
const digest = (identifier, code) =>
  createHmac("sha256", e.JWT_REFRESH_SECRET)
    .update("otp:" + identifier + ":" + code)
    .digest("hex");
async function deliver(to, code) {
  const text =
    "HealthChain verification code " +
    code +
    ". Expires in five minutes. Never share this code.";
  if (to.includes("@") && e.SMTP_HOST) {
    const mail = nodemailer.createTransport({
      host: e.SMTP_HOST,
      port: e.SMTP_PORT,
      secure: e.SMTP_PORT === 465,
      requireTLS: true,
      connectionTimeout: 10000,
      socketTimeout: 15000,
      auth: { user: e.SMTP_USER, pass: e.SMTP_PASS },
    });
    return mail.sendMail({
      from: e.SMTP_FROM,
      to,
      subject: "HealthChain verification",
      text,
    });
  }
  if (to.startsWith("+") && e.TWILIO_SID) {
    const r = await fetch(
      "https://api.twilio.com/2010-04-01/Accounts/" +
        e.TWILIO_SID +
        "/Messages.json",
      {
        method: "POST",
        headers: {
          Authorization:
            "Basic " +
            Buffer.from(e.TWILIO_SID + ":" + e.TWILIO_TOKEN).toString("base64"),
        },
        body: new URLSearchParams({ From: e.TWILIO_FROM, To: to, Body: text }),
        signal: AbortSignal.timeout(10000),
      },
    );
    check(r.ok, 503, "Delivery unavailable");
    return;
  }
  if (e.NODE_ENV === "test") return;
  check(
    e.NODE_ENV === "development" && e.DEV_SHOW_OTP && process.stderr.isTTY,
    503,
    "Configure delivery or interactive development mode",
  );
  process.stderr.write(text + "\n");
}
export async function send(identifier) {
  if (e.NODE_ENV === "production") {
    if (identifier.includes("@") && !e.SMTP_HOST) throw new AppError(503,"Email verification is awaiting sender setup. Use a demo account for now.");
    if (!identifier.includes("@") && !e.TWILIO_SID) throw new AppError(503,"SMS is unavailable. Use your registered email.");
  }
  const code = String(randomInt(100000, 1000000)),
    hash = digest(identifier, code);
  try {
    await Otp.findOneAndUpdate(
      { identifier, sentAt: { $lte: new Date(Date.now() - 60000) } },
      {
        $set: {
          sentAt: new Date(),
          digest: hash,
          attempts: 0,
          expiresAt: new Date(Date.now() + 300000),
        },
      },
      { upsert: true },
    );
  } catch (err) {
    if (err.code === 11000)
      throw new AppError(429, "Wait before requesting another code");
    throw err;
  }
  try {
    await deliver(identifier, code);
  } catch {
    await Otp.deleteOne({ identifier, digest: hash });
    throw new AppError(503, "Code delivery unavailable");
  }
  return e.NODE_ENV === "test" ? code : undefined;
}
export async function consume(identifier, code) {
  const filter = {
    identifier,
    expiresAt: { $gt: new Date() },
    attempts: { $lt: 5 },
  };
  const row = await Otp.findOneAndUpdate(
    filter,
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
  check(
    row &&
      (await Otp.findOneAndUpdate(
        {
          _id: row._id,
          digest: digest(identifier, code),
          expiresAt: { $gt: new Date() },
        },
        { $set: { attempts: 5, digest: "used" } },
      )),
    400,
    "Invalid or expired code",
  );
}
