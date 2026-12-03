import "server-only";
import { strToU8, zipSync } from "fflate";
import jsQR from "jsqr";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import { buildSvg, logoBox, qrMatrix, type QrStyle } from "./qr-svg";
import { isHexColor } from "./url";

export const FORMATS = ["png", "jpg", "svg", "pdf", "webp", "eps"] as const;
export type Format = (typeof FORMATS)[number];
const MIME: Record<Format | "zip", string> = {
  png: "image/png",
  jpg: "image/jpeg",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  webp: "image/webp",
  eps: "application/postscript",
  zip: "application/zip",
};

export const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const LOGO_FORMATS = new Set(["png", "jpeg", "svg", "webp", "gif", "heif", "tiff", "avif"]);
const LOGO_SCALES = [0.22, 0.2, 0.17, 0.14, 0.12];

export function baseUrl(): string {
  return (process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}
export function shortUrl(code: string): string {
  return `${baseUrl()}/q/${code}`;
}

export function parseStyle(o: unknown): QrStyle {
  const v = (o ?? {}) as Record<string, unknown>;
  const size = [512, 1024, 2048].includes(Number(v.size)) ? Number(v.size) : 1024;
  const margin = Math.min(10, Math.max(0, Math.round(Number(v.margin ?? 4)) || 0));
  return {
    fg: isHexColor(v.fg) ? v.fg.toLowerCase() : "#000000",
    bg: isHexColor(v.bg) ? v.bg.toLowerCase() : "#ffffff",
    size,
    margin: Number.isFinite(margin) ? margin : 4,
  };
}

/**
 * Validate an uploaded logo by its real bytes (sharp sniffs the format; extensions are
 * ignored), then re-encode as a ≤512px PNG. Re-encoding strips EXIF/metadata and
 * rasterizes SVG, so uploaded SVG is never stored or served as-is.
 */
export async function sanitizeLogo(input: Buffer): Promise<Buffer> {
  if (input.length === 0 || input.length > MAX_LOGO_BYTES) throw new Error("Logo must be 1 byte to 5 MB");
  const format = await sharp(input, { limitInputPixels: 40_000_000 })
    .metadata()
    .then((m) => m.format as string | undefined)
    .catch(() => {
      throw new Error("Unsupported or corrupt image");
    });
  if (!format || !LOGO_FORMATS.has(format)) throw new Error(`Unsupported image type: ${format}`);
  try {
    return await sharp(input, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
  } catch {
    throw new Error(
      format === "heif" ? "This HEIC file could not be decoded here. Please export it as PNG or JPG." : "Could not read image",
    );
  }
}

const pngDataUri = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

export async function rasterize(svg: string, format: "png" | "jpg" | "webp" = "png"): Promise<Buffer> {
  const img = sharp(Buffer.from(svg));
  if (format === "jpg") return img.flatten({ background: "#ffffff" }).jpeg({ quality: 95 }).toBuffer();
  if (format === "webp") return img.webp({ lossless: true }).toBuffer();
  return img.png().toBuffer();
}

/** Decode the rendered QR with jsQR; true only if it reads back the exact text. */
export async function scansAs(svg: string, text: string): Promise<boolean> {
  // Re-render at a fixed 600px so verification cost does not depend on output size.
  const small = svg.replace(/width="\d+" height="\d+"/, 'width="600" height="600"');
  const { data, info } = await sharp(Buffer.from(small)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const res = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height);
  return res?.data === text;
}

/**
 * Pick the largest logo scale (≤22% of QR width) that still decodes.
 * ok=false means even the smallest size failed: the caller must warn the user.
 */
export async function fitLogo(text: string, style: QrStyle, logo: Buffer | null) {
  if (!logo) {
    const ok = await scansAs(buildSvg(text, style, null), text);
    return { scale: null, ok };
  }
  const dataUri = pngDataUri(logo);
  for (const scale of LOGO_SCALES) {
    if (await scansAs(buildSvg(text, style, { dataUri, scale }), text)) return { scale, ok: true };
  }
  return { scale: LOGO_SCALES[LOGO_SCALES.length - 1], ok: false };
}

export type RenderInput = {
  text: string;
  style: QrStyle;
  logo: Buffer | null;
  logoScale: number | null;
  label: string | null;
};

function svgFor(r: RenderInput): string {
  return buildSvg(
    r.text,
    r.style,
    r.logo && r.logoScale ? { dataUri: pngDataUri(r.logo), scale: r.logoScale } : null,
  );
}

async function renderPdf(r: RenderInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4 in points
  const png = await pdf.embedPng(await rasterize(svgFor({ ...r, style: { ...r.style, size: 2048 } })));
  const qrSize = 360;
  const x = (595.28 - qrSize) / 2;
  const y = 841.89 / 2 - qrSize / 2 + 40;
  page.drawImage(png, { x, y, width: qrSize, height: qrSize });
  if (r.label) {
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    // Standard fonts are WinAnsi-only; replace anything outside Latin-1.
    const text = r.label.replace(/[^\x20-\x7e\xa0-\xff]/g, "?").slice(0, 80);
    let fontSize = 20;
    while (font.widthOfTextAtSize(text, fontSize) > 500 && fontSize > 8) fontSize--;
    page.drawText(text, {
      x: (595.28 - font.widthOfTextAtSize(text, fontSize)) / 2,
      y: y - 40,
      size: fontSize,
      font,
      color: rgb(0.1, 0.1, 0.1),
    });
  }
  pdf.setTitle(r.label ?? "QR code");
  return pdf.save();
}

async function renderEps(r: RenderInput): Promise<string> {
  const withLogo = !!(r.logo && r.logoScale);
  const { n, dark } = qrMatrix(r.text, withLogo);
  const m = r.style.margin;
  const u = 10; // points per module
  const total = (n + m * 2) * u;
  const col = (hex: string) =>
    [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)).join(" ");
  const lines = [
    "%!PS-Adobe-3.0 EPSF-3.0",
    `%%BoundingBox: 0 0 ${total} ${total}`,
    `%%Title: ${(r.label ?? "QR code").replace(/[^\x20-\x7e]/g, "")}`,
    "%%EndComments",
    `${col(r.style.bg)} setrgbcolor 0 0 ${total} ${total} rectfill`,
    `${col(r.style.fg)} setrgbcolor`,
  ];
  for (let row = 0; row < n; row++)
    for (let c = 0; c < n; c++)
      if (dark(row, c)) lines.push(`${(c + m) * u} ${total - (row + m + 1) * u} ${u} ${u} rectfill`);
  if (withLogo) {
    const g = logoBox(n, m, r.logoScale!);
    const px = 256;
    const raw = await sharp(r.logo!)
      .resize(px, px, { fit: "contain", background: "#ffffff" })
      .flatten({ background: "#ffffff" })
      .removeAlpha()
      .raw()
      .toBuffer();
    const boxY = total - (g.boxAt + g.box) * u;
    const logoY = total - (g.logoAt + g.logo) * u;
    lines.push(
      `1 1 1 setrgbcolor ${g.boxAt * u} ${boxY} ${g.box * u} ${g.box * u} rectfill`,
      "gsave",
      `${g.logoAt * u} ${logoY} translate ${g.logo * u} ${g.logo * u} scale`,
      `/picstr ${px * 3} string def`,
      `${px} ${px} 8 [${px} 0 0 -${px} 0 ${px}] {currentfile picstr readhexstring pop} false 3 colorimage`,
      ...(raw.toString("hex").match(/.{1,128}/g) ?? []),
      "grestore",
    );
  }
  lines.push("showpage", "%%EOF");
  return lines.join("\n");
}

export async function renderFormat(r: RenderInput, format: Format): Promise<Uint8Array> {
  switch (format) {
    case "svg":
      return strToU8(svgFor(r));
    case "png":
    case "jpg":
    case "webp":
      return rasterize(svgFor(r), format);
    case "pdf":
      return renderPdf(r);
    case "eps":
      return strToU8(await renderEps(r));
  }
}

export function fileBase(label: string | null, code: string): string {
  const slug = (label ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // "Ünïcode" -> "Unicode"
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || code}-qr`;
}

export async function renderDownload(r: RenderInput, code: string, format: Format | "zip") {
  const base = fileBase(r.label, code);
  if (format === "zip") {
    const files: Record<string, Uint8Array> = {};
    for (const f of FORMATS) files[`${base}.${f}`] = await renderFormat(r, f);
    return { body: zipSync(files), mime: MIME.zip, filename: `${base}.zip` };
  }
  return { body: await renderFormat(r, format), mime: MIME[format], filename: `${base}.${format}` };
}
