import { z } from "zod";
export const id = z.string().regex(/^[a-f0-9]{24}$/i).transform(x => x.toLowerCase());
export const identifier = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .transform((s) => (/^\d{10}$/.test(s) ? "+91" + s : s))
  .pipe(z.union([z.email(), z.string().regex(/^\+[1-9]\d{7,14}$/)]));
export const password = z
  .string()
  .min(12)
  .max(72)
  .refine((x) => Buffer.byteLength(x) <= 72);
export const short = z.string().trim().min(1).max(200);
export const person = {
  name: short,
  gender: short,
  address: z.string().max(500),
};
export const patientFields = {
  ...person,
  age: z.coerce.number().int().min(0).max(130),
  date_of_birth: z.coerce
    .date()
    .max(new Date("2200-01-01"))
    .refine((d) => d <= new Date()),
  blood_group: short,
  emergency_contact: short,
};
export const providerFields = {
  ...person,
  specialization: short,
  hospital: short,
  clinic_name: short,
  qualification: short,
  registration_number: short,
};
export const validate = (schema) => (req, res, next) => {
  req.body = schema.parse(req.body);
  next();
};
export const query = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  patient: id.optional(),
  provider: id.optional(),
  search: short.optional(),
  q: short.optional(),
  type: short.optional(),
  status: short.optional(),
  role: short.optional(),
  action: short.optional(),
  date: z.iso.date().optional(),
});
export function search(q, keys) {
  const term = q.search || q.q;
  return term
    ? { $or: keys.map((k) => ({ [k]: new RegExp(term.replace(/[$.*+?^{}()|[\]\\]/g, "\\$&"), "i") })) }
    : {};
}
export async function list(
  Model,
  filter,
  q,
  projection = "-__v",
  populate = [],
) {
  const count = await Model.countDocuments(filter);
  const results = await Model.find(filter)
    .select(projection)
    .sort({ createdAt: -1, _id: -1 })
    .skip((q.page - 1) * q.limit)
    .limit(q.limit)
    .populate(populate);
  return { count, results };
}
