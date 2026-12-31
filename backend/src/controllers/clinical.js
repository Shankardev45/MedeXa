import mongoose from "mongoose";
import { MedicalRecord } from "../models/index.js";
import { list, search } from "../middlewares/validate.js";
import { guard } from "../middlewares/consentGuard.js";
import { tx } from "../config/db.js";
import { append, log } from "../services/auditService.js";
import * as storage from "../services/storageService.js";
import { found } from "../utils/AppError.js";
import logger from "../config/logger.js";
export function handlers(Model, scope, keys) {
  return {
    async get(req, res) {
      const q = req.q,
        patient = await guard(req, q.patient, scope, true);
      const filter = { patient, ...search(q, keys) };
      if (q.type && Model.schema.path("type")) filter.type = q.type;
      if (q.provider) filter.provider = q.provider;
      if (q.date)
        filter.date = {
          $gte: new Date(q.date),
          $lt: new Date(Date.parse(q.date) + 86400000),
        };
      const data = await list(Model, filter, q);
      await log(
        scope + "_READ",
        req.user.id,
        q.patient || req.patient?.id || "authorized-list",
      );
      res.json(data);
    },
    async create(req, res) {
      const patient = await guard(req, req.body.patient, scope);
      const key = req.file ? await storage.put(req.file) : undefined;
      let row;
      try {
        row = await tx(async () => {
          await guard(req, patient, scope);
          const _id = new mongoose.Types.ObjectId();
          const doc = await Model.create({
            ...req.body,
            _id,
            patient,
            provider: req.provider?.id,
            created_by: req.user.id,
            ...(key
              ? {
                  storage_key: key,
                  mime: req.file.mimetype,
                  file: "/api/records/" + _id + "/file/",
                }
              : {}),
          });
          await append(scope + "_CREATE", req.user.id, doc.id);
          return doc;
        });
      } catch (err) {
        if (key && !err.hasErrorLabel?.("UnknownTransactionCommitResult"))
          await storage
            .remove(key)
            .catch(() =>
              logger.error("Orphaned upload requires reconciliation"),
            );
        throw err;
      }
      res.status(201).json(row);
    },
    async remove(req, res) {
      await tx(async () => {
        const doc = found(await Model.findById(req.params.id));
        await guard(req, String(doc.patient), scope);
        await doc.deleteOne();
        await append(scope + "_DELETE", req.user.id, doc.id);
      });
      res.json({ deleted: true });
    },
  };
}
export async function download(req, res) {
  const doc = found(
    await MedicalRecord.findOne({
      _id: req.params.id,
      storage_key: { $exists: true },
    }),
  );
  await guard(req, String(doc.patient), "Records");
  await log("FILE_READ", req.user.id, doc.id);
  res
    .set("Content-Disposition", "attachment")
    .type(doc.mime)
    .send(await storage.read(doc.storage_key));
}
