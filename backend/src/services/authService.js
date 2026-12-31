import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { randomUUID, randomBytes, randomInt, createHash } from "node:crypto";
import { env } from "../config/env.js";
import { tx } from "../config/db.js";
import {
  User,
  Patient,
  Provider,
  RefreshToken,
  providers,
} from "../models/index.js";
import { append } from "./auditService.js";
import { check } from "../utils/AppError.js";
import { patientFields, providerFields } from "../middlewares/validate.js";
import { z } from "zod";
export const hashPassword = (p) => bcrypt.hash(p, 12);
const digest = (s) => createHash("sha256").update(s).digest("hex");
const jwtOptions = { issuer: "healthchain", audience: "healthchain-web" };
export function decode(token, refresh = false) {
  try {
    const data = jwt.verify(
      token,
      refresh ? env.JWT_REFRESH_SECRET : env.JWT_ACCESS_SECRET,
      { ...jwtOptions, algorithms: ["HS256"] },
    );
    if (data.kind === (refresh ? "refresh" : "access")) return data;
  } catch {
    /* generic failure */
  }
  check(false, 401, "Invalid or expired session");
}
export async function createAccount(
  identifier,
  role,
  fields,
  passwordHash,
  registered_by,
) {
  const user = await User.create({ identifier, role, password: passwordHash });
  const base = {
    user: user.id,
    ...(identifier.includes("@")
      ? { email: identifier }
      : { phone: identifier }),
    name: "Member",
  };
  let profile;
  if (role === "patient") {
    const abha_id = Array.from({ length: 14 }, () => randomInt(10))
      .join("")
      .replace(/^(..)(....)(....)(....)$/, "$1-$2-$3-$4");
    profile = await Patient.create({
      ...base,
      ...z.object(patientFields).partial().parse(fields),
      abha_id,
      registered_by,
      qr_key: randomBytes(32).toString("base64url"),
    });
  } else if (providers.includes(role)) {
    profile = await Provider.create({
      ...base,
      ...z.object(providerFields).partial().parse(fields),
      role,
    });
  }
  await append("REGISTER", registered_by || user.id, profile?.id || user.id);
  return { user, profile };
}
async function issue(user) {
  check(user?.enabled, 401, "Invalid session");
  const sign = (kind, secret, expiresIn) =>
    jwt.sign({ kind, v: user.version }, secret, {
      ...jwtOptions,
      subject: user.id,
      jwtid: randomUUID(),
      expiresIn,
      algorithm: "HS256",
    });
  const access = sign("access", env.JWT_ACCESS_SECRET, "15m"),
    refresh = sign("refresh", env.JWT_REFRESH_SECRET, "7d");
  await RefreshToken.create({
    user: user.id,
    digest: digest(refresh),
    expiresAt: new Date(Date.now() + 604800000),
  });
  await append("LOGIN", user.id, user.id);
  const phone = user.identifier.startsWith("+") ? user.identifier : "";
  return {
    access,
    refresh,
    role: user.role,
    phone,
    user: { id: user.id, identifier: user.identifier, role: user.role, phone },
  };
}
const dummy = bcrypt.hashSync(randomUUID(), 12);
export async function login({ identifier, password }) {
  const u = await User.findOne({ identifier }).select("+password");
  const valid = await bcrypt.compare(password, u?.password || dummy);
  check(valid && u?.password && u.enabled, 401, "Invalid credentials");
  return tx(async () =>
    issue(await User.findOne({ _id: u.id, version: u.version })),
  );
}
export async function otpLogin({
  identifier,
  role,
  intent,
  password,
  ...fields
}) {
  const hash =
    intent === "register" && password
      ? await hashPassword(password)
      : undefined;
  return tx(async () => {
    if (intent === "register")
      return issue((await createAccount(identifier, role, fields, hash)).user);
    const user = await User.findOne({ identifier });
    check(
      user && (!role || role === user.role),
      401,
      "Invalid account or role",
    );
    return issue(user);
  });
}
export async function reset({ identifier, new_password }) {
  const password = await hashPassword(new_password);
  await tx(async () => {
    const u = await User.findOneAndUpdate(
      { identifier },
      { $set: { password }, $inc: { version: 1 } },
    );
    check(u, 400, "Invalid account");
    await RefreshToken.deleteMany({ user: u.id });
    await append("RESET_PASSWORD", u.id, u.id);
  });
}
export async function rotate(token) {
  const data = decode(token, true);
  return tx(async () => {
    const old = await RefreshToken.findOneAndUpdate(
      {
        user: data.sub,
        digest: digest(token),
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { revokedAt: new Date() } },
    );
    check(old, 401, "Refresh token unavailable");
    return issue(await User.findOne({ _id: data.sub, version: data.v }));
  });
}
