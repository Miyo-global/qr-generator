import { NextResponse } from "next/server";
import { cleanLabel, logoFromBody } from "@/lib/api-input";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { fitLogo, parseStyle, shortUrl } from "@/lib/render";
import { qrCodes } from "@/lib/schema";
import { generateCode, normalizeUrl } from "@/lib/url";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  if (!(await rateLimit(req, "create", 30, 60))) {
    return NextResponse.json({ error: "Too many QR codes created, wait a minute" }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const destination = normalizeUrl(String(body.destination ?? ""));
  if (!destination) {
    return NextResponse.json({ error: "Enter a valid http(s) website link" }, { status: 400 });
  }
  let logo: Buffer | null;
  try {
    logo = await logoFromBody(body.logo);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  const style = parseStyle(body.style);
  const label = cleanLabel(body.label);

  // Codes are random; on the rare unique-constraint clash, try a new one.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();
    const fit = await fitLogo(shortUrl(code), style, logo);
    try {
      const [row] = await db
        .insert(qrCodes)
        .values({
          code,
          label,
          destination,
          fgColor: style.fg,
          bgColor: style.bg,
          size: style.size,
          margin: style.margin,
          logo,
          logoScale: fit.scale,
        })
        .returning({ id: qrCodes.id, code: qrCodes.code });
      return NextResponse.json({ ...row, shortUrl: shortUrl(row.code), scanOk: fit.ok, logoScale: fit.scale });
    } catch (e) {
      if ((e as { code?: string }).code !== "23505") throw e;
    }
  }
  return NextResponse.json({ error: "Could not allocate a code, try again" }, { status: 500 });
}
