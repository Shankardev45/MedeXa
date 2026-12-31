import dotenv from "dotenv";
dotenv.config({ quiet: true });
import { z } from "zod";
const secret = z.string().min(32);
const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");
const settings = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(8000),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
  JWT_ACCESS_SECRET: secret,
  JWT_REFRESH_SECRET: secret,
  QR_SIGNING_SECRET: secret,
  ALLOWED_ORIGINS: z
    .string()
    .transform((s) => s.split(",").map((x) => x.trim()))
    .pipe(
      z.array(
        z
          .string()
          .url()
          .refine((x) => new URL(x).origin === x),
      ),
    ),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  DEV_SHOW_OTP: flag,
  ENABLE_EXTERNAL_AI: flag,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  GEMINI_MODEL: z.string().default("gemini-3.1-flash-lite"),
  ...Object.fromEntries(
    "SMTP_HOST SMTP_USER SMTP_PASS SMTP_FROM TWILIO_SID TWILIO_TOKEN TWILIO_FROM S3_BUCKET S3_REGION GEMINI_API_KEY SEED_PASSWORD ADMIN_EMAIL ADMIN_PASSWORD"
      .split(" ")
      .map((k) => [k, z.string().optional()]),
  ),
});
const parsed = settings.safeParse(process.env);
if (!parsed.success)
  throw Error(
    "Invalid environment keys " +
      parsed.error.issues.map((i) => i.path.join(".")).join(", "),
  );
export const env = parsed.data;
if (
  new Set([
    env.JWT_ACCESS_SECRET,
    env.JWT_REFRESH_SECRET,
    env.QR_SIGNING_SECRET,
  ]).size !== 3
)
  throw Error("Use independent secrets");
if (env.NODE_ENV === "production") {
  if (
    env.DEV_SHOW_OTP ||
    env.ALLOWED_ORIGINS.some((x) => !x.startsWith("https://"))
  )
    throw Error("Require HTTPS origins and disable OTP display");
  for (const group of [["S3_BUCKET","S3_REGION"],["SMTP_HOST","SMTP_USER","SMTP_PASS","SMTP_FROM"],["TWILIO_SID","TWILIO_TOKEN","TWILIO_FROM"]]) {
    if (group.some(k=>env[k]) && !group.every(k=>env[k])) throw Error("Incomplete provider configuration");
  }
}

