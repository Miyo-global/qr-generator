// Pure helpers (no imports) so tests can run them with plain `node --test`.

/**
 * Normalize a user-typed destination. Adds https:// when no scheme is given.
 * Returns null for anything that is not a real http(s) URL — this blocks
 * javascript:, data:, file:, and every other scheme.
 */
export function normalizeUrl(input: string): string | null {
  let s = input.trim();
  if (!s || s.length > 2048 || /[\s<>"]/.test(s)) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s)?.[1]?.toLowerCase();
  if (!scheme) s = `https://${s}`;
  else if (scheme !== "http" && scheme !== "https") {
    // "example.com:8080/x" parses as scheme "example.com"; only allow that when it looks like a host.
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+:\d+/i.test(s)) return null;
    s = `https://${s}`;
  }
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  const host = u.hostname;
  if (host !== "localhost" && !/^[^.]+(\.[^.]+)+$/.test(host)) return null;
  return u.toString();
}

const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/l/I

/** Random 8-char URL-safe code. Uniqueness is enforced by the DB constraint. */
export function generateCode(length = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
  let out = "";
  for (const b of bytes) {
    if (b >= 256 - (256 % ALPHABET.length)) continue; // avoid modulo bias
    out += ALPHABET[b % ALPHABET.length];
    if (out.length === length) return out;
  }
  return generateCode(length);
}

export const CODE_RE = /^[A-Za-z0-9_-]{7,8}$/;

export function isHexColor(s: unknown): s is string {
  return typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);
}

/** WCAG relative-luminance contrast ratio between two #rrggbb colors. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Bucket a user agent into a device type. No fingerprinting beyond this. */
export function deviceType(ua: string | null): string {
  if (!ua) return "desktop";
  if (/bot|crawl|spider|preview|curl|wget/i.test(ua)) return "bot";
  if (/ipad|tablet|kindle|silk|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android/i.test(ua)) return "mobile";
  return "desktop";
}
