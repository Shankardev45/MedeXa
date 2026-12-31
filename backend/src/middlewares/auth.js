import { decode } from "../services/authService.js";
import { User, Patient, Provider, providers } from "../models/index.js";
import { check } from "../utils/AppError.js";
import { wrap } from "../utils/asyncHandler.js";
export const auth = wrap(async (req, res, next) => {
  const data = decode(req.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1]);
  const u = await User.findOne({
    _id: data.sub,
    enabled: true,
    version: data.v,
  });
  check(u, 401, "Invalid session");
  req.user = u;
  if (u.role === "patient") req.patient = await Patient.findOne({ user: u.id });
  if (providers.includes(u.role))
    req.provider = await Provider.findOne({ user: u.id });
  check(
    u.role === "admin" || req.provider || req.patient,
    403,
    "Profile unavailable",
  );
  next();
});
