import { and, eq, isNull, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Nav } from "@/components/nav";
import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { shortUrl } from "@/lib/render";
import { qrCodes } from "@/lib/schema";

export const dynamic = "force-dynamic";

export default async function QrStats({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect("/login");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [qr] = await db
    .select({
      code: qrCodes.code,
      label: qrCodes.label,
      destination: qrCodes.destination,
      status: qrCodes.status,
      scanCount: qrCodes.scanCount,
    })
    .from(qrCodes)
    .where(and(eq(qrCodes.id, id), isNull(qrCodes.deletedAt)));
  if (!qr) notFound();

  // Daily counts for the last 30 days (UTC), zero-filled.
  const days = await db.execute<{ day: string; n: number }>(sql`
    SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE(count(s.id), 0)::int AS n
    FROM generate_series((now() at time zone 'utc')::date - 29, (now() at time zone 'utc')::date, '1 day') d
    LEFT JOIN scans s ON s.qr_id = ${id} AND (s.scanned_at at time zone 'utc')::date = d
    GROUP BY d ORDER BY d`);
  const breakdown = await db.execute<{ kind: string; key: string; n: number }>(sql`
    SELECT 'device' AS kind, device AS key, count(*)::int AS n FROM scans
      WHERE qr_id = ${id} AND scanned_at > now() - interval '30 days' GROUP BY device
    UNION ALL
    SELECT 'country', COALESCE(country, '??'), count(*)::int FROM scans
      WHERE qr_id = ${id} AND scanned_at > now() - interval '30 days' GROUP BY country
    ORDER BY n DESC`);

  const max = Math.max(1, ...days.map((d) => d.n));
  const total30 = days.reduce((a, d) => a + d.n, 0);
  const W = 600;
  const H = 160;
  const bw = W / days.length;

  return (
    <>
      <Nav />
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        <Link href="/dashboard" className="btn text-slate-700 hover:bg-slate-200">
          ← Back
        </Link>
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h1 className="text-xl font-semibold">{qr.label || qr.code}</h1>
          <p className="font-mono text-sm text-slate-600">{shortUrl(qr.code)}</p>
          <p className="truncate text-sm text-slate-600">→ {qr.destination}</p>
          <p className="mt-2 text-sm">
            Status: <strong>{qr.status}</strong> · All-time scans: <strong>{qr.scanCount}</strong> · Last 30 days:{" "}
            <strong>{total30}</strong>
          </p>
        </section>
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="mb-3 font-semibold">Scans, last 30 days</h2>
          <svg viewBox={`0 0 ${W} ${H + 20}`} className="w-full" role="img" aria-label={`${total30} scans in the last 30 days`}>
            {days.map((d, i) => {
              const h = (d.n / max) * H;
              return (
                <g key={d.day}>
                  <rect x={i * bw + 2} y={H - h} width={bw - 4} height={Math.max(h, 1)} rx={2} className="fill-indigo-500">
                    <title>{`${d.day}: ${d.n}`}</title>
                  </rect>
                  {i % 7 === 0 && (
                    <text x={i * bw} y={H + 15} className="fill-slate-500 text-[10px]">
                      {d.day.slice(5)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          <p className="mt-1 text-xs text-slate-500">Peak: {max === 1 && total30 === 0 ? 0 : max} / day (UTC days)</p>
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          {(["device", "country"] as const).map((kind) => (
            <div key={kind} className="rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="mb-2 font-semibold capitalize">{kind}</h2>
              <ul className="space-y-1 text-sm">
                {breakdown
                  .filter((b) => b.kind === kind)
                  .map((b) => (
                    <li key={b.key} className="flex justify-between">
                      <span>{b.key}</span>
                      <span className="tabular-nums">{b.n}</span>
                    </li>
                  ))}
                {!breakdown.some((b) => b.kind === kind) && <li className="text-slate-500">No scans yet</li>}
              </ul>
            </div>
          ))}
        </section>
      </main>
    </>
  );
}
