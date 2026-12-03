import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { cleanLabel } from "@/lib/api-input";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { qrCodes } from "@/lib/schema";
import { normalizeUrl } from "@/lib/url";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function idFrom(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Edit destination / label / status. The QR image (its code) never changes. */
export async function PATCH(req: Request, ctx: Ctx) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const id = await idFrom(ctx);
  if (!id) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const set: Partial<typeof qrCodes.$inferInsert> = { updatedAt: new Date() };
  if ("destination" in body) {
    const d = normalizeUrl(String(body.destination ?? ""));
    if (!d) return NextResponse.json({ error: "Enter a valid http(s) website link" }, { status: 400 });
    set.destination = d;
  }
  if ("label" in body) set.label = cleanLabel(body.label);
  if ("status" in body) {
    if (body.status !== "active" && body.status !== "stopped") {
      return NextResponse.json({ error: "Bad status" }, { status: 400 });
    }
    set.status = body.status;
  }
  const rows = await db
    .update(qrCodes)
    .set(set)
    .where(and(eq(qrCodes.id, id), isNull(qrCodes.deletedAt)))
    .returning({ id: qrCodes.id });
  if (!rows.length) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** Soft delete only: the row (and its code) stays so the code is never reused. */
export async function DELETE(req: Request, ctx: Ctx) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const id = await idFrom(ctx);
  if (!id) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const rows = await db
    .update(qrCodes)
    .set({ deletedAt: new Date(), status: "stopped", updatedAt: new Date() })
    .where(and(eq(qrCodes.id, id), isNull(qrCodes.deletedAt)))
    .returning({ id: qrCodes.id });
  if (!rows.length) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
