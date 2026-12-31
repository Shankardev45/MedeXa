import { createHash } from "node:crypto";
export const hashChain = ({
  seq,
  action,
  actor,
  target,
  timestamp,
  prev_hash,
}) =>
  createHash("sha256")
    .update(JSON.stringify([seq, action, actor, target, timestamp, prev_hash]))
    .digest("hex");
