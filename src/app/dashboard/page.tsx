import { and, desc, eq, ilike, isNull, or, type SQL } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Nav } from "@/components/nav";
import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { shortUrl } from "@/lib/render";
import { qrCodes } from "@/lib/schema";
import { QrTable } from "./qr-table";

export const dynamic = "force-dynamic";

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  if (!(await isAdmin())) redirect("/login");
  const { q = "", status = "" } = await searchParams;

  const where: SQL[] = [isNull(qrCodes.deletedAt)];
  if (status === "active" || status === "stopped") where.push(eq(qrCodes.status, status));
  const term = q.trim().slice(0, 100);
  if (term) {
    const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(or(ilike(qrCodes.label, like), ilike(qrCodes.destination, like), ilike(qrCodes.code, like))!);
  }

  // ponytail: no pagination, capped at 500 rows. Add paging when the list outgrows that.
  const rows = await db
    .select({
      id: qrCodes.id,
      code: qrCodes.code,
      label: qrCodes.label,
      destination: qrCodes.destination,
      status: qrCodes.status,
      scanCount: qrCodes.scanCount,
      createdAt: qrCodes.createdAt,
      lastScannedAt: qrCodes.lastScannedAt,
    })
    .from(qrCodes)
    .where(and(...where))
    .orderBy(desc(qrCodes.createdAt))
    .limit(500);

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-6xl space-y-4 p-4">
        <h1 className="text-xl font-semibold">QR codes</h1>
        <form className="flex flex-wrap gap-2" role="search">
          <label htmlFor="q" className="sr-only">
            Search
          </label>
          <input id="q" name="q" defaultValue={q} placeholder="Search label, link or code" className="input max-w-sm" />
          <label htmlFor="status" className="sr-only">
            Status
          </label>
          <select id="status" name="status" defaultValue={status} className="input w-40">
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="stopped">Stopped</option>
          </select>
          <button className="btn-secondary">Filter</button>
        </form>
        <QrTable
          rows={rows.map((r) => ({
            ...r,
            shortUrl: shortUrl(r.code),
            createdAt: r.createdAt.toISOString(),
            lastScannedAt: r.lastScannedAt?.toISOString() ?? null,
          }))}
        />
      </main>
    </>
  );
}
