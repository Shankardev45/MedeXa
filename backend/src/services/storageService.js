import {
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { s3, bucket } from "../config/storage.js";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import { env } from "../config/env.js";
import { check } from "../utils/AppError.js";
const atlas = () => mongoose.connection.db.collection("attachments");
const useAtlas = !s3 && env.NODE_ENV === "production";
const path = (key) => {
  check(env.NODE_ENV !== "production" && /^[\da-f-]{36}$/.test(key), 500);
  return "uploads/" + key;
};
export async function put(file) {
  const Key = randomUUID();
  if (useAtlas) await atlas().insertOne({_id:Key,content:file.buffer});
  else if (s3)
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key,
        Body: file.buffer,
        ContentType: file.mimetype,
        ServerSideEncryption: "AES256",
      }),
    );
  else {
    await mkdir("uploads", { recursive: true, mode: 0o700 });
    await writeFile(path(Key), file.buffer, { mode: 0o600, flag: "wx" });
  }
  return Key;
}
export async function remove(Key) {
  if (useAtlas) return atlas().deleteOne({_id:Key});
  if (s3) await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key }));
  else await unlink(path(Key));
}
export async function read(Key) {
  if (useAtlas) {
    const doc = await atlas().findOne({_id:Key},{promoteBuffers:true});
    check(doc,404,"Attachment missing");
    return doc.content;
  }
  if (!s3) return readFile(path(Key));
  const result = await s3.send(new GetObjectCommand({ Bucket: bucket, Key }));
  return Buffer.from(await result.Body.transformToByteArray());
}
