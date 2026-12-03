import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// One client per serverless instance. prepare:false keeps it compatible with
// transaction-mode poolers (Neon pooled URL / PgBouncer).
const globalForDb = globalThis as unknown as { sql?: ReturnType<typeof postgres> };
const client =
  globalForDb.sql ??
  postgres(process.env.DATABASE_URL ?? "postgres://invalid", { prepare: false, max: 5 });
if (process.env.NODE_ENV !== "production") globalForDb.sql = client;

export const db = drizzle(client, { schema });
