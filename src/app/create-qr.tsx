"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { contrastRatio, normalizeUrl } from "@/lib/url";

const FORMATS = ["png", "jpg", "svg", "pdf", "webp", "eps"] as const;
const MAX_UPLOAD = 4 * 1024 * 1024; // Vercel request bodies cap at 4.5 MB

type Created = { id: number; code: string; shortUrl: string; scanOk: boolean };

/** Big files are shrunk in the browser first (server still validates and re-encodes). */
async function shrinkIfLarge(file: File): Promise<Blob> {
  if (file.size <= MAX_UPLOAD) return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error("File too large for this browser to shrink. Use an image under 4 MB.");
  const scale = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Resize failed"))), "image/png"));
}

export function CreateQr() {
  const { toast, toastNode } = useToast();
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [useLogo, setUseLogo] = useState(false);
  const [logo, setLogo] = useState<string | null>(null); // sanitized PNG, base64
  const [uploading, setUploading] = useState(false);
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState("#ffffff");
  const [size, setSize] = useState(1024);
  const [margin, setMargin] = useState(4);
  const [preview, setPreview] = useState<{ image: string; scanOk: boolean; logoScale: number | null } | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  const normalized = url ? normalizeUrl(url) : null;
  const contrast = contrastRatio(fg, bg);
  const lowContrast = contrast < 4;
  const activeLogo = useLogo ? logo : null;

  // Live preview, debounced.
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      const res = await fetch("/api/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ style: { fg, bg, size, margin }, logo: activeLogo, code: created?.code }),
        signal: ctrl.signal,
      }).catch(() => null);
      if (res?.ok) setPreview(await res.json());
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [fg, bg, size, margin, activeLogo, created?.code]);

  async function onLogo(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", await shrinkIfLarge(file), file.name);
      const res = await fetch("/api/logo", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      setLogo(data.logo);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setUploading(false);
    }
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!normalized) return toast("Enter a valid website link", true);
    if (useLogo && !logo) return toast("Upload a logo or turn the logo off", true);
    setCreating(true);
    const res = await fetch("/api/qr", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ destination: normalized, label, logo: activeLogo, style: { fg, bg, size, margin } }),
    });
    const data = await res.json();
    setCreating(false);
    if (!res.ok) return toast(data.error ?? "Create failed", true);
    setCreated(data);
    toast(data.scanOk ? "QR code created" : "Created, but it may not scan reliably — check the warning");
  }

  function reset() {
    setCreated(null);
    setUrl("");
    setLabel("");
  }

  const locked = !!created;

  return (
    <main className="mx-auto grid max-w-6xl gap-6 p-4 md:grid-cols-[1fr_380px]">
      <form onSubmit={onCreate} className="space-y-5 rounded-2xl bg-white p-5 shadow-sm">
        <h1 className="text-xl font-semibold">Create a QR code</h1>

        <div>
          <label htmlFor="url" className="label">
            Website link
          </label>
          <input
            id="url"
            className="input"
            inputMode="url"
            placeholder="example.com/page"
            value={url}
            disabled={locked}
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={!!url && !normalized}
            aria-describedby="url-help"
            required
          />
          <p id="url-help" className={`mt-1 text-xs ${url && !normalized ? "text-red-600" : "text-slate-500"}`}>
            {url && !normalized ? "Not a valid http(s) link." : normalized ? `Will open: ${normalized}` : "https:// is added if missing."}
          </p>
        </div>

        <div>
          <label htmlFor="label" className="label">
            Name / label <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input id="label" className="input" value={label} disabled={locked} onChange={(e) => setLabel(e.target.value)} />
        </div>

        <fieldset className="space-y-3" disabled={locked}>
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="h-5 w-5 accent-indigo-600"
              checked={useLogo}
              onChange={(e) => setUseLogo(e.target.checked)}
            />
            <span className="text-sm font-medium">Add logo in center</span>
          </label>
          {useLogo && (
            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-dashed border-slate-300 p-3">
              <input
                type="file"
                accept="image/*,.heic,.heif,.svg"
                aria-label="Logo image"
                className="text-sm file:btn-secondary file:mr-3"
                onChange={(e) => onLogo(e.target.files?.[0])}
              />
              {uploading && <span className="text-sm text-slate-500">Processing…</span>}
              {logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`data:image/png;base64,${logo}`} alt="Logo preview" className="h-16 w-16 rounded border object-contain" />
              )}
              <p className="w-full text-xs text-slate-500">PNG, JPG, SVG, WEBP, GIF or HEIC · max 5 MB</p>
            </div>
          )}
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2" disabled={locked}>
          <div>
            <label htmlFor="fg" className="label">
              Foreground
            </label>
            <div className="flex gap-2">
              <input id="fg" type="color" className="h-11 w-14 rounded border" value={fg} onChange={(e) => setFg(e.target.value)} />
              <span className="self-center font-mono text-sm">{fg}</span>
            </div>
          </div>
          <div>
            <label htmlFor="bg" className="label">
              Background
            </label>
            <div className="flex gap-2">
              <input id="bg" type="color" className="h-11 w-14 rounded border" value={bg} onChange={(e) => setBg(e.target.value)} />
              <span className="self-center font-mono text-sm">{bg}</span>
            </div>
          </div>
          <div>
            <label htmlFor="size" className="label">
              Size (PNG / JPG / WEBP)
            </label>
            <select id="size" className="input" value={size} onChange={(e) => setSize(Number(e.target.value))}>
              {[512, 1024, 2048].map((s) => (
                <option key={s} value={s}>
                  {s} × {s} px
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="margin" className="label">
              Margin: {margin} modules
            </label>
            <input
              id="margin"
              type="range"
              min={0}
              max={10}
              className="h-11 w-full accent-indigo-600"
              value={margin}
              onChange={(e) => setMargin(Number(e.target.value))}
            />
          </div>
        </fieldset>

        {lowContrast && (
          <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            Low contrast ({contrast.toFixed(1)}:1). Many phones won&apos;t scan this. Use a dark foreground on a light background.
          </p>
        )}
        {margin < 2 && <p className="text-sm text-amber-700">A margin under 2 can make scanning unreliable.</p>}

        {!created ? (
          <button className="btn-primary w-full sm:w-auto" disabled={creating || !normalized || uploading}>
            {creating ? "Creating…" : "Create QR code"}
          </button>
        ) : (
          <button type="button" className="btn-secondary" onClick={reset}>
            Create another
          </button>
        )}
      </form>

      <aside className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="font-semibold">{created ? "Your QR code" : "Live preview"}</h2>
        <div className="grid aspect-square place-items-center overflow-hidden rounded-lg border bg-slate-100">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview.image} alt="QR code preview" className="h-full w-full object-contain" />
          ) : (
            <span className="text-sm text-slate-500">Loading…</span>
          )}
        </div>
        {preview && !preview.scanOk && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            This QR did not decode in our scan test. Use a smaller/simpler logo, more contrast, or a bigger margin.
          </p>
        )}
        {preview?.scanOk && useLogo && preview.logoScale && (
          <p className="text-xs text-slate-500">
            Scan test passed · logo at {Math.round(preview.logoScale * 100)}% of QR width.
          </p>
        )}
        {!created && <p className="text-xs text-slate-500">Preview uses a placeholder code; the real one is assigned on create.</p>}

        {created && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-slate-100 px-2 py-2 text-sm">{created.shortUrl}</code>
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  await navigator.clipboard.writeText(created.shortUrl);
                  toast("Short link copied");
                }}
              >
                Copy
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {FORMATS.map((f) => (
                <a
                  key={f}
                  className="btn-secondary uppercase"
                  href={`/api/qr/${created.id}/download?format=${f}`}
                  onClick={() => toast(`Downloading ${f.toUpperCase()}`)}
                >
                  {f}
                </a>
              ))}
            </div>
            <a
              className="btn-primary w-full"
              href={`/api/qr/${created.id}/download?format=zip`}
              onClick={() => toast("Downloading ZIP with all formats")}
            >
              Download all (ZIP)
            </a>
          </div>
        )}
      </aside>
      {toastNode}
    </main>
  );
}
