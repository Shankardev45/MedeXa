import { createHmac, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { env } from "../config/env.js";
import { check, found } from "../utils/AppError.js";
import { Patient } from "../models/index.js";
const sign = (value) =>
  createHmac("sha256", env.QR_SIGNING_SECRET).update(value).digest("base64url");
export async function generate(p) {
  const expires = Date.now() + 300000;
  const data = p.qr_key + "." + expires,
    qr_value = data + "." + sign(data);
  const qr_code = await QRCode.toDataURL(qr_value, { width: 320 });
  return {
    qr_value,
    qr_code,
    qr_image: qr_code,
    expires_at: new Date(expires),
  };
}
export async function lookup(value) {
  check(/^[\w-]{43}\.\d{13}\.[\w-]{43}$/.test(value), 400, "Invalid QR");
  const [qr_key, expires, sig] = value.split(".");
  check(
    timingSafeEqual(
      Buffer.from(sig),
      Buffer.from(sign(qr_key + "." + expires)),
    ) && Number(expires) > Date.now(),
    400,
    "Invalid or expired QR",
  );
  return found(await Patient.findOne({ qr_key }));
}
