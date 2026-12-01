/**
 * CHIPWAVE — URL share encoding for FORGE programs.
 *
 * A small assembled program is embedded in the URL hash (#rom=...) so any
 * device can open and run it — user-generated content on a static site,
 * no backend involved.
 *
 * Format:  #rom=v1.<base64url(payload)>
 *   payload = [0xC7 0x3E] magic · [0x01] version · [hash_hi hash_lo] FNV-16
 *             · <program bytes>
 *
 * Shared code is visible to anyone holding the link; the UI says so.
 */

const MAGIC0 = 0xc7;
const MAGIC1 = 0x3e;
const VERSION = 0x01;
export const MAX_SHARE_BYTES = 2800; // keeps the full URL comfortably under ~3800 chars

function fnv16(bytes: Uint8Array): number {
  let hsh = 0x811c;
  for (let k = 0; k < bytes.length; k++) {
    hsh ^= bytes[k];
    hsh = (hsh * 0x9e37) & 0xffff;
  }
  return hsh;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let k = 0; k < bytes.length; k += chunk) {
    bin += String.fromCharCode(...bytes.subarray(k, k + chunk));
  }
  const b64 = typeof btoa === "function" ? btoa(bin) : Buffer.from(bytes).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  let bin: string;
  if (typeof atob === "function") {
    bin = atob(padded);
  } else {
    bin = Buffer.from(padded, "base64").toString("binary");
  }
  const out = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
  return out;
}

export interface ShareBuild {
  ok: boolean;
  /** full URL including #rom=... */
  url: string;
  reason?: string;
}

export function buildShareUrl(bytes: Uint8Array, baseUrl?: string): ShareBuild {
  if (bytes.length === 0) return { ok: false, url: "", reason: "Nothing to share — assemble a program first." };
  if (bytes.length > MAX_SHARE_BYTES)
    return {
      ok: false,
      url: "",
      reason: `Program is ${bytes.length} bytes; URL sharing is capped at ${MAX_SHARE_BYTES} bytes so links stay usable. Use "Download .ch8" instead.`,
    };
  const payload = new Uint8Array(5 + bytes.length);
  payload[0] = MAGIC0;
  payload[1] = MAGIC1;
  payload[2] = VERSION;
  const hsh = fnv16(bytes);
  payload[3] = (hsh >> 8) & 0xff;
  payload[4] = hsh & 0xff;
  payload.set(bytes, 5);
  const encoded = bytesToBase64Url(payload);
  const base = baseUrl ?? (typeof location !== "undefined" ? location.origin + location.pathname : "");
  return { ok: true, url: `${base}#rom=v1.${encoded}` };
}

export class ShareDecodeError extends Error {}

/** Decode a "#rom=v1.xxx" hash. Throws ShareDecodeError with a friendly reason. */
export function decodeShareHash(hash: string): Uint8Array {
  const m = hash.match(/^#?rom=v1\.([A-Za-z0-9\-_]+)$/);
  if (!m) throw new ShareDecodeError("This link is not a valid CHIPWAVE program share.");
  let payload: Uint8Array;
  try {
    payload = base64UrlToBytes(m[1]);
  } catch {
    throw new ShareDecodeError("The share data is corrupted and could not be decoded.");
  }
  if (payload.length < 5) throw new ShareDecodeError("The share data is truncated.");
  if (payload[0] !== MAGIC0 || payload[1] !== MAGIC1 || payload[2] !== VERSION)
    throw new ShareDecodeError("This share uses an unknown format version.");
  const bytes = payload.subarray(5);
  if (bytes.length === 0) throw new ShareDecodeError("The shared program is empty.");
  if (bytes.length > 3584) throw new ShareDecodeError("The shared program is too large for a classic CHIP-8 (max 3584 bytes).");
  const want = (payload[3] << 8) | payload[4];
  if (fnv16(bytes) !== want)
    throw new ShareDecodeError("Checksum mismatch — the link was truncated or altered in transit.");
  return new Uint8Array(bytes);
}
