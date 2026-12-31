import { ChainHead, AuditLog } from "../models/index.js";
import { hashChain } from "../utils/hashChain.js";
import { tx } from "../config/db.js";
// Call append inside the same transaction as the mutation.
export async function append(action, actor, target) {
  const head = await ChainHead.findByIdAndUpdate(
    "global",
    { $inc: { seq: 1 } },
    { returnDocument: "after" },
  );
  const event = {
    action,
    actor: String(actor),
    target: String(target),
    timestamp: new Date().toISOString(),
    seq: head.seq,
    prev_hash: head.hash,
  };
  head.hash = hashChain(event);
  await AuditLog.create({ ...event, tx_hash: head.hash });
  await head.save();
}
export const log = (...args) => tx(() => append(...args));
export const verify = () =>
  tx(async () => {
    const head = await ChainHead.findById("global");
    let hash = "0".repeat(64),
      seq = 0;
    for await (const row of AuditLog.find({}).sort({ seq: 1 }).cursor()) {
      if (
        row.seq !== ++seq ||
        row.prev_hash !== hash ||
        hashChain(row) !== row.tx_hash
      )
        throw Error("Audit mismatch at " + seq);
      hash = row.tx_hash;
    }
    if (seq !== head.seq || hash !== head.hash) throw Error("Head mismatch");
    return { seq, hash };
  });
