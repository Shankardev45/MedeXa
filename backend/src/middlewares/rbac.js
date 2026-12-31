import { check } from "../utils/AppError.js";
export const allow =
  (...roles) =>
  (req, res, next) => {
    check(roles.includes(req.user.role), 403, "Role not permitted");
    next();
  };
export const verified = (req, res, next) => {
  check(
    !req.provider || req.provider.is_verified,
    403,
    "Provider verification required",
  );
  next();
};
