const MAX_TEXT_LENGTH = 200;

/**
 * Strips whitespace runs, redacts HMAC headers, Bearer tokens, 64-char hex digests,
 * and sensitive key/value pairs, and caps length to 200 chars.
 */
export function sanitizeLogText(
  input: string | undefined,
  fallback = "Unknown error",
): string {
  if (!input) {
    return fallback;
  }
  const collapsed = input
    .replace(
      /(X-LendLoop-(?:Signature|Timestamp)\s*[:=]\s*)([^\s,;]+)/gi,
      "$1[REDACTED]",
    )
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/\b[0-9a-fA-F]{64}\b/g, "[HEX64_REDACTED]")
    .replace(
      /(\b(?:secret|token|password|apikey|api_key|authorization)\s*[:=]\s*)(?!Bearer\b)([^\s&;,]+)/gi,
      "$1[REDACTED]",
    )
    .replace(/\s+/g, " ")
    .trim();

  if (!collapsed) {
    return fallback;
  }
  return collapsed.slice(0, MAX_TEXT_LENGTH);
}
