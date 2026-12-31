import pino from "pino";
export default pino({
  base: undefined,
  redact: [
    "password",
    "otp_code",
    "authorization",
    "refresh",
    "access",
    "body",
  ],
});
