import * as service from "../services/authService.js";
import { env } from "../config/env.js";
import * as otp from "../services/otpService.js";
export async function send(req, res) {
  await otp.send(req.body.identifier);
  const terminal = env.NODE_ENV === "development" && env.DEV_SHOW_OTP &&
    (req.body.identifier.includes("@") ? !env.SMTP_HOST : !env.TWILIO_SID);
  res.json({ message: terminal
    ? "Local demo: open the terminal running npm run dev. Find HealthChain verification code and enter the six digits within 5 minutes. No SMS or email was sent."
    : req.body.identifier.includes("@") && env.SMTP_HOST
      ? "Check your inbox and spam folder. The code expires in 5 minutes."
      : "Code sent" });
}
export async function login(req, res) {
  res.json(await service.login(req.body));
}
export async function verify(req, res) {
  await otp.consume(req.body.identifier, req.body.otp_code);
  res.json(await service.otpLogin(req.body));
}
export async function reset(req, res) {
  await otp.consume(req.body.identifier, req.body.otp_code);
  await service.reset(req.body);
  res.json({ message: "Password updated" });
}
export async function refresh(req, res) {
  res.json(await service.rotate(req.body.refresh));
}

