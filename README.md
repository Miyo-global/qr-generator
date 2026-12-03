# QR Generator (internal)

Internal QR code generator for all of our companies and websites. QR codes never expire: each one encodes a permanent
short link on this app's domain (`https://qr-generator-miyogloball.vercel.app/q/<code>`), which redirects to a destination we can edit, stop, or reactivate at any time.
No third-party QR service, no trial, no scan limit.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Postgres (Neon / Vercel Postgres) via Drizzle ·
`qrcode` + `sharp` + `jsqr` + `pdf-lib` + `fflate`.

> ⚠️ **The domain is the QR code.** Every printed QR points at `NEXT_PUBLIC_BASE_URL/q/<code>`.
> If that domain expires, is transferred, or stops pointing at this app, **every QR code ever printed stops working**.
> Keep the domain on auto-renew, and never change the `/q/<code>` path format.

## Features

- **Create**: website link (validated; `https://` added if missing; `javascript:`, `data:`, `file:` and every other
  non-http(s) scheme blocked), optional label, optional centre logo (PNG, JPG, SVG, WEBP, GIF, HEIC where the server's
  image library can decode it; max 5 MB), colours (with low-contrast warning), size 512 / 1024 / 2048 px, margin. Live preview.
- **Logo safety**: error correction H, logo ≤ 22% of the QR width on a white padded box. After rendering, the server
  decodes the QR with jsQR; if it fails it shrinks the logo (22 → 20 → 17 → 14 → 12%) and retries, and warns the user if it still fails.
- **Downloads**: PNG, JPG, SVG, PDF (A4, QR centred, label below), WEBP, EPS, and *Download all* (ZIP).
  Files are named `<label-or-code>-qr.<ext>`.
- **Dashboard**: search, filter by status, copy link, download again, edit destination/label, stop/reactivate,
  soft delete (with confirm). Per-QR page with a 30-day scan chart plus device and country breakdown.
- **Scan tracking**: count, timestamp, device type (mobile/tablet/desktop/bot) and country (Vercel `x-vercel-ip-country`).
  **No IP addresses are stored.**

## How it stays up

- `/q/<code>` (`src/app/q/[code]/route.ts`) is a tiny serverless function: one indexed lookup on `qr_codes.code`
  (unique index), a 10 s per-instance cache, then a `302`. Scan tracking runs after the response (`after()`), so a
  tracking failure never blocks a redirect. Any error shows the "no longer active" page instead of crashing.
  Because of the cache, a stop/edit can take up to ~10 s to reach a warm instance.
- Codes are random 8-char strings (no `0 O 1 l I`). Rows are only soft-deleted, so the unique constraint guarantees a code is never reused.
- Stopped and deleted codes show "This QR code is no longer active".

## Security

- Every page and API except `/q/<code>` and `/login` requires the admin session. `src/proxy.ts` redirects anonymous
  users, and every route handler re-checks (`requireAdmin`), including an Origin check on writes.
- One shared admin password, stored only as an scrypt hash (`ADMIN_PASSWORD_HASH`). Session cookie is HMAC-signed,
  `httpOnly`, `secure` in production, `sameSite=lax`, 7-day expiry.
- Rate limits are stored in Postgres (so they hold across serverless instances): login 5 per 15 min, create 30/min,
  logo upload 60/min, per client (IP is hashed, never stored raw).
- Uploads are checked by their real bytes (sharp sniffs the format; the extension is ignored), then re-encoded to a
  ≤ 512 px PNG. This strips EXIF/metadata and rasterizes SVG, so an uploaded SVG is never stored or served.

## Environment variables

| Name | Description |
| --- | --- |
| `DATABASE_URL` | Postgres URL. On Vercel use the **pooled** Neon URL (`...-pooler...`, `sslmode=require`). |
| `ADMIN_PASSWORD_HASH` | Output of `npm run hash-password -- 'your-password'` (format `salt:hash`). |
| `SESSION_SECRET` | Random string, ≥ 32 chars: `openssl rand -hex 32`. Changing it logs everyone out. |
| `NEXT_PUBLIC_BASE_URL` | The app's permanent domain. Production: `https://qr-generator-miyogloball.vercel.app`. Never a per-deployment URL (`qr-generator-<hash>-...vercel.app`). |

## Local setup

```bash
npm install
cp .env.example .env.local      # fill in the values
npm run hash-password -- 'choose-a-password'   # paste output into ADMIN_PASSWORD_HASH
DATABASE_URL=... npm run db:migrate
npm run dev
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

## Live

https://qr-generator-miyogloball.vercel.app (Vercel team `miyogloball`, Neon project `qr-generator`).

## Deploy to Vercel

1. Create a Postgres database: Vercel → Storage → Neon (or neon.tech directly).
2. Import this repo in Vercel (framework: Next.js).
3. Set the four env vars above for Production (and Preview if used).
4. Run the migrations once against the production DB: `DATABASE_URL=<prod url> npm run db:migrate`.
   Do this again whenever a new file appears in `drizzle/`.
5. Set `NEXT_PUBLIC_BASE_URL` to the project's stable production domain (`https://qr-generator-miyogloball.vercel.app`) and redeploy.
   Do not rename the Vercel project or move it to another team: that changes this domain and breaks every printed QR.
6. Smoke test: log in, create a QR, scan it with a phone.

Request bodies on Vercel are limited to 4.5 MB. Logos over 4 MB are shrunk in the browser before upload; the server
still validates and re-encodes them.

## Database schema changes

Edit `src/lib/schema.ts`, then `npm run db:generate` (creates a SQL file in `drizzle/`), commit it, and run
`npm run db:migrate`. Never drop or rename `qr_codes.code`.

## Backups

- **Neon** keeps point-in-time restore history (length depends on plan). Restore by creating a branch from a past
  timestamp in the Neon console, then point `DATABASE_URL` at it or copy data back.
- **Our own copy** (recommended weekly, and before every migration):

  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --file="qr-backup-$(date +%F).dump"
  ```

  Restore into an empty database:

  ```bash
  pg_restore --no-owner --dbname="$NEW_DATABASE_URL" qr-backup-YYYY-MM-DD.dump
  ```

  Store dumps outside Vercel/Neon (e.g. the company Google Drive). The `qr_codes` table alone is enough to keep every
  printed QR working; `scans` is analytics only.

## Known limits

- Dashboard lists up to 500 codes without pagination.
- HEIC decoding depends on the image library build on the server; if it can't decode a file, the user is asked to export it as PNG/JPG.
- PDF labels use a standard font, so characters outside Latin-1 show as `?` in the PDF (other formats are unaffected).
