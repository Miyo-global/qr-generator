// ─────────────────────────────────────────────────────────────────────────────
// PERMANENT CONTRACT: every printed QR code encodes  <NEXT_PUBLIC_BASE_URL>/q/<code>.
// Never rename, move, or change the format of this route, or every QR ever
// printed stops working. Add new behaviour elsewhere; keep this path forever.
// ─────────────────────────────────────────────────────────────────────────────
import { after } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { qrCodes, scans } from "@/lib/schema";
import { CODE_RE, deviceType } from "@/lib/url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Entry = { id: number; destination: string; active: boolean; at: number };
// ponytail: per-instance cache, 10s TTL. Stop/edit can take up to 10s to show on a warm instance.
const cache = new Map<string, Entry>();
const TTL_MS = 10_000;

function inactive(status = 410): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>QR code not active</title></head>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a">
<main style="text-align:center;padding:24px"><h1 style="font-size:1.5rem">This QR code is no longer active</h1>
<p style="color:#475569">Please contact the organisation that shared it.</p></main></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

async function lookup(code: string): Promise<Entry | null> {
  const hit = cache.get(code);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;
  const [row] = await db
    .select({
      id: qrCodes.id,
      destination: qrCodes.destination,
      status: qrCodes.status,
      deletedAt: qrCodes.deletedAt,
    })
    .from(qrCodes)
    .where(eq(qrCodes.code, code))
    .limit(1);
  if (!row) return null;
  const entry = {
    id: row.id,
    destination: row.destination,
    active: row.status === "active" && !row.deletedAt,
    at: Date.now(),
  };
  if (cache.size > 5000) cache.clear();
  cache.set(code, entry);
  return entry;
}

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await ctx.params;
    if (!CODE_RE.test(code)) return inactive(404);
    const entry = await lookup(code);
    if (!entry) return inactive(404);
    if (!entry.active) return inactive();

    const device = deviceType(req.headers.get("user-agent"));
    const country = req.headers.get("x-vercel-ip-country")?.slice(0, 2) || null;
    // Record the scan after the redirect is sent; a tracking failure never blocks a scan.
    after(async () => {
      try {
        await db.insert(scans).values({ qrId: entry.id, device, country });
        await db
          .update(qrCodes)
          .set({ scanCount: sql`${qrCodes.scanCount} + 1`, lastScannedAt: sql`now()` })
          .where(eq(qrCodes.id, entry.id));
      } catch (e) {
        console.error("scan tracking failed", e);
      }
    });

    return new Response(null, {
      status: 302,
      headers: { location: entry.destination, "cache-control": "no-store" },
    });
  } catch (e) {
    console.error("redirect failed", e);
    return inactive(503);
  }
}
