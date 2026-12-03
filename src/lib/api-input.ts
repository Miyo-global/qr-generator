import "server-only";
import { sanitizeLogo } from "./render";

/** Logo arrives as base64 from the client; never trust it — re-validate and re-encode. */
export async function logoFromBody(v: unknown): Promise<Buffer | null> {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || v.length > 8_000_000) throw new Error("Invalid logo");
  return sanitizeLogo(Buffer.from(v, "base64"));
}

export function cleanLabel(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120);
  return s || null;
}
