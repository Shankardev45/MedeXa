import mongoose from "mongoose";
import { ChainHead } from "../models/index.js";
import { env } from "./env.js";
mongoose.set("transactionAsyncLocalStorage", true);
export const tx = (fn) =>
  mongoose.connection.transaction(fn, {
    writeConcern: { w: "majority" },
    readConcern: { level: "snapshot" },
  });
export async function connect() {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw Error("MongoDB replica set required");
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  await ChainHead.updateOne(
    { _id: "global" },
    { $setOnInsert: { seq: 0, hash: "0".repeat(64) } },
    { upsert: true },
  );
}
