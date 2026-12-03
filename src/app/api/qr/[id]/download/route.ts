import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { FORMATS, type Format, renderDownload, shortUrl } from "@/lib/render";
import { qrCodes } from "@/lib/schema";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const id = Number((await ctx.params).id);
  const format = new URL(req.url).searchParams.get("format") ?? "png";
  if (!Number.isInteger(id) || !(format === "zip" || (FORMATS as readonly string[]).includes(format))) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const [qr] = await db
    .select()
    .from(qrCodes)
    .where(and(eq(qrCodes.id, id), isNull(qrCodes.deletedAt)))
    .limit(1);
  if (!qr) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const file = await renderDownload(
    {
      text: shortUrl(qr.code),
      style: { fg: qr.fgColor, bg: qr.bgColor, size: qr.size, margin: qr.margin },
      logo: qr.logo,
      logoScale: qr.logoScale,
      label: qr.label,
    },
    qr.code,
    format as Format | "zip",
  );
  return new Response(Buffer.from(file.body), {
    headers: {
      "content-type": file.mime,
      "content-disposition": `attachment; filename="${file.filename}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
