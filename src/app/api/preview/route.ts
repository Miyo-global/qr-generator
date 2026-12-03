import { NextResponse } from "next/server";
import { logoFromBody } from "@/lib/api-input";
import { requireAdmin } from "@/lib/auth";
import { buildSvg } from "@/lib/qr-svg";
import { fitLogo, parseStyle, rasterize, shortUrl } from "@/lib/render";

export const runtime = "nodejs";

// Live preview. Before a QR is saved we encode a placeholder code of the same
// length, so the preview has the same module count as the final QR.
export async function POST(req: Request) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const style = { ...parseStyle(body.style), size: 512 };
    const logo = await logoFromBody(body.logo);
    const code = typeof body.code === "string" && /^[A-Za-z0-9]{7,8}$/.test(body.code) ? body.code : "PREVIEW0";
    const text = shortUrl(code);
    const fit = await fitLogo(text, style, logo);
    const svg = buildSvg(
      text,
      style,
      logo && fit.scale ? { dataUri: `data:image/png;base64,${logo.toString("base64")}`, scale: fit.scale } : null,
    );
    const png = await rasterize(svg);
    return NextResponse.json({
      image: `data:image/png;base64,${png.toString("base64")}`,
      scanOk: fit.ok,
      logoScale: fit.scale,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
