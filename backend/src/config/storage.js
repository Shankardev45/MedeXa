import { S3Client } from "@aws-sdk/client-s3";
import { env } from "./env.js";
export const bucket = env.S3_BUCKET;
export const s3 = bucket ? new S3Client({ region: env.S3_REGION }) : null;
