import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "./db";

function clientKey(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // Hash so raw IPs are never written to the database.
  return createHash("sha256").update(`${process.env.SESSION_SECRET}:${ip}`).digest("hex").slice(0, 32);
}

/**
 * Fixed-window limiter stored in Postgres, so it holds across serverless instances.
 * Returns true when the request is allowed.
 */
export async function rateLimit(
  req: Request,
  bucket: string,
  limit: number,
  windowSec: number,
): Promise<boolean> {
  const key = `${bucket}:${clientKey(req)}`;
  const rows = await db.execute<{ count: number }>(sql`
    INSERT INTO rate_limits (key, window_start, count) VALUES (${key}, now(), 1)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.window_start < now() - make_interval(secs => ${windowSec})
                   THEN 1 ELSE rate_limits.count + 1 END,
      window_start = CASE WHEN rate_limits.window_start < now() - make_interval(secs => ${windowSec})
                   THEN now() ELSE rate_limits.window_start END
    RETURNING count`);
  return Number(rows[0]?.count ?? 0) <= limit;
}
