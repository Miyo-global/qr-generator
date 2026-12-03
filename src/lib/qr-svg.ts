import QRCode from "qrcode";

export type QrStyle = {
  fg: string;
  bg: string;
  margin: number; // quiet zone, in modules
  size: number; // output px for raster formats
};

export type QrLogo = { dataUri: string; scale: number } | null;

export function qrMatrix(text: string, withLogo: boolean) {
  // H (30% recovery) when a logo covers the centre, M otherwise.
  const qr = QRCode.create(text, { errorCorrectionLevel: withLogo ? "H" : "M" });
  const n = qr.modules.size;
  return { n, dark: (r: number, c: number) => qr.modules.get(r, c) === 1 };
}

/** Geometry of the logo box in module units, shared by SVG and EPS output. */
export function logoBox(n: number, margin: number, scale: number) {
  const logo = n * scale; // logo edge = scale × QR width (quiet zone excluded)
  const pad = 1; // one module of white padding around the logo
  const box = logo + pad * 2;
  const boxAt = margin + (n - box) / 2;
  return { logo, box, boxAt, logoAt: boxAt + pad };
}

export function buildSvg(text: string, style: QrStyle, logo: QrLogo): string {
  const { n, dark } = qrMatrix(text, !!logo);
  const m = style.margin;
  const total = n + m * 2;
  let d = "";
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) if (dark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;

  let logoSvg = "";
  if (logo) {
    const g = logoBox(n, m, logo.scale);
    logoSvg =
      `<rect x="${g.boxAt}" y="${g.boxAt}" width="${g.box}" height="${g.box}" rx="${g.box * 0.12}" fill="#ffffff"/>` +
      `<image x="${g.logoAt}" y="${g.logoAt}" width="${g.logo}" height="${g.logo}" preserveAspectRatio="xMidYMid meet" href="${logo.dataUri}"/>`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${style.size}" height="${style.size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">` +
    `<rect width="${total}" height="${total}" fill="${style.bg}"/>` +
    `<path d="${d}" fill="${style.fg}"/>` +
    logoSvg +
    `</svg>`
  );
}
