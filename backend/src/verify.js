import mongoose from "mongoose";
import { connect } from "./config/db.js";
import { verify } from "./services/auditService.js";
try {
  await connect();
  console.log(await verify());
} finally {
  await mongoose.disconnect();
}
