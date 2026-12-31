import { auth } from "./auth.js";
export const optionalAuth = (req, res, next) =>
  req.get("authorization") ? auth(req, res, next) : next();
