import multer from "multer";
import { AppError, check } from "../utils/AppError.js";
const signatures = {
  "application/pdf": "255044462d",
  "image/jpeg": "ffd8ff",
  "image/png": "89504e470d0a1a0a",
};
const parse = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 1,
    fileSize: 10 * 1024 ** 2,
    fields: 20,
    fieldSize: 32768,
    parts: 22,
  },
  fileFilter(req, file, cb) {
    if (
      !Object.hasOwn(signatures, file.mimetype) ||
      !["file", "document", "attachment"].includes(file.fieldname)
    )
      return cb(new AppError(400, "Expected PDF, JPEG or PNG file"));
    cb(null, true);
  },
}).any();
export function inspect(req, res, next) {
  req.file = req.files?.[0];
  if (req.file)
    check(
      req.file.buffer
        .subarray(0, 8)
        .toString("hex")
        .startsWith(signatures[req.file.mimetype]),
      400,
      "File signature mismatch",
    );
  next();
}

export const upload = (req, res, next) =>
  parse(req, res, (err) =>
    next(
      err && !(err instanceof multer.MulterError) && !(err instanceof AppError)
        ? new AppError(400, "Invalid multipart request")
        : err,
    ),
  );
