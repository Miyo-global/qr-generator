// Run: npm test   (Node >= 23 runs TypeScript directly)
import assert from "node:assert/strict";
import { test } from "node:test";
import jsQR from "jsqr";
import sharp from "sharp";
import { buildSvg } from "../src/lib/qr-svg.ts";
import { contrastRatio, generateCode, normalizeUrl } from "../src/lib/url.ts";

const style = { fg: "#000000", bg: "#ffffff", margin: 4, size: 600 };
const TEXT = "https://qr.example.com/q/Ab3dEf7h";

async function decode(svg: string) {
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height)?.data;
}

test("normalizeUrl accepts http(s) and adds https://", () => {
  assert.equal(normalizeUrl("example.com"), "https://example.com/");
  assert.equal(normalizeUrl(" http://a.b/c?d=1 "), "http://a.b/c?d=1");
  assert.equal(normalizeUrl("example.com:8080/x"), "https://example.com:8080/x");
});

test("normalizeUrl blocks dangerous and bogus input", () => {
  for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,hi", "file:///etc/passwd",
    "ftp://a.b", "", "not a url", "https://nodot", "https://user:pw@a.com"]) {
    assert.equal(normalizeUrl(bad), null, bad);
  }
});

test("generateCode is 8 URL-safe chars and varies", () => {
  const codes = new Set(Array.from({ length: 500 }, () => generateCode()));
  assert.equal(codes.size, 500);
  for (const c of codes) assert.match(c, /^[A-Za-z0-9]{8}$/);
});

test("contrastRatio", () => {
  assert.ok(contrastRatio("#000000", "#ffffff") > 20);
  assert.ok(contrastRatio("#777777", "#888888") < 1.5);
});

test("QR without logo decodes", async () => {
  assert.equal(await decode(buildSvg(TEXT, style, null)), TEXT);
});

test("QR with 22% logo (H level) decodes", async () => {
  const logo = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#e11d48" } }).png().toBuffer();
  const svg = buildSvg(TEXT, style, { dataUri: `data:image/png;base64,${logo.toString("base64")}`, scale: 0.22 });
  assert.match(svg, /<image /);
  // Logo pixels really rendered (centre is red, not black/white).
  const { data, info } = await sharp(Buffer.from(svg)).raw().toBuffer({ resolveWithObject: true });
  const mid = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels;
  assert.deepEqual([data[mid], data[mid + 1], data[mid + 2]], [0xe1, 0x1d, 0x48]);
  assert.equal(await decode(svg), TEXT);
});
