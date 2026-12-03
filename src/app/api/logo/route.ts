import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { MAX_LOGO_BYTES, sanitizeLogo } from "@/lib/render";

export const runtime = "nodejs";

/** Accepts any image, returns a sanitized PNG (base64) the client keeps until "Create". */
export async function POST(req: Request) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  if (!(await rateLimit(req, "logo", 60, 60))) {
    return NextResponse.json({ error: "Too many uploads, slow down" }, { status: 429 });
  }
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX_LOGO_BYTES) return NextResponse.json({ error: "Max 5 MB" }, { status: 413 });
  try {
    const png = await sanitizeLogo(Buffer.from(await file.arrayBuffer()));
    return NextResponse.json({ logo: png.toString("base64") });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
