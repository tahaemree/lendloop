const encoder = new TextEncoder();

export type VerifySignedRequestParams = {
  secret: string | undefined;
  method: string;
  pathname: string;
  rawBody: string;
  timestampHeader: string | null | undefined;
  signatureHeader: string | null | undefined;
  nowSec?: number;
  maxSkewSec?: number;
};

export type VerifySignedRequestResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "missing_secret"
        | "missing_headers"
        | "invalid_timestamp"
        | "timestamp_out_of_window"
        | "invalid_signature";
    };

function buildCanonicalPayload(
  timestamp: string,
  method: string,
  pathname: string,
  rawBody: string,
): string {
  return `${timestamp}.${method.toUpperCase()}.${pathname}.${rawBody}`;
}

function bytesToHex(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let hex = "";
  for (let i = 0; i < view.length; i++) {
    hex += view[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function hexToBytes32(hex: string): Uint8Array | null {
  const normalized = hex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) {
    return null;
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = Number.parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Signs `${timestamp}.${METHOD}.${pathname}.${rawBody}` using HMAC-SHA256
 * and returns a 64-character lowercase hex digest.
 */
export async function signCanonicalPayload(
  secret: string,
  timestamp: string | number,
  method: string,
  pathname: string,
  rawBody: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const canonical = buildCanonicalPayload(
    String(timestamp),
    method,
    pathname,
    rawBody,
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(canonical),
  );
  return bytesToHex(signature);
}

/**
 * Constant-time byte XOR comparison for 64-char hex HMAC-SHA256 digests.
 */
export function constantTimeEqualHex(a: string, b: string): boolean {
  const bytesA = hexToBytes32(a);
  const bytesB = hexToBytes32(b);
  if (!bytesA || !bytesB) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < 32; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

/**
 * Validates that a timestamp header is an integer Unix-seconds value within maxSkewSec.
 */
export function validateTimestampHeader(
  timestampHeader: string | null | undefined,
  nowSec: number = Math.floor(Date.now() / 1000),
  maxSkewSec = 300,
): { ok: true; timestamp: string } | { ok: false; reason: "missing_headers" | "invalid_timestamp" | "timestamp_out_of_window" } {
  if (!timestampHeader) {
    return { ok: false, reason: "missing_headers" };
  }
  const trimmedTs = timestampHeader.trim();
  if (!/^\d+$/.test(trimmedTs)) {
    return { ok: false, reason: "invalid_timestamp" };
  }
  const timestampSec = Number(trimmedTs);
  if (!Number.isSafeInteger(timestampSec)) {
    return { ok: false, reason: "invalid_timestamp" };
  }
  if (Math.abs(nowSec - timestampSec) > maxSkewSec) {
    return { ok: false, reason: "timestamp_out_of_window" };
  }
  return { ok: true, timestamp: trimmedTs };
}

/**
 * Verifies an incoming HMAC-SHA256 signed HTTP request with a 300s replay window.
 */
export async function verifySignedRequest({
  secret,
  method,
  pathname,
  rawBody,
  timestampHeader,
  signatureHeader,
  nowSec,
  maxSkewSec = 300,
}: VerifySignedRequestParams): Promise<VerifySignedRequestResult> {
  if (!secret) {
    return { ok: false, reason: "missing_secret" };
  }
  if (!timestampHeader || !signatureHeader) {
    return { ok: false, reason: "missing_headers" };
  }

  const tsCheck = validateTimestampHeader(timestampHeader, nowSec, maxSkewSec);
  if (!tsCheck.ok) {
    return tsCheck;
  }

  const expected = await signCanonicalPayload(
    secret,
    tsCheck.timestamp,
    method,
    pathname,
    rawBody,
  );

  if (!constantTimeEqualHex(expected, signatureHeader)) {
    return { ok: false, reason: "invalid_signature" };
  }

  return { ok: true };
}
