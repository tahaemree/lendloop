const CLERK_PLACEHOLDER_PATTERN =
  /replace_me|placeholder|your[-_]|changeme|\.\.\.|^<.*>$/i;
const CLERK_KEY_PATTERN = /^(pk|sk)_(test|live)_[A-Za-z0-9+/=_$-]{8,}$/;

const CONVEX_PLACEHOLDER_PATTERN =
  /your-deployment|replace_me|placeholder|\.\.\.|^<.*>$/i;

export function isConfiguredClerkKey(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || CLERK_PLACEHOLDER_PATTERN.test(trimmed)) {
    return false;
  }
  return CLERK_KEY_PATTERN.test(trimmed);
}

export function parseValidConvexUrl(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || CONVEX_PLACEHOLDER_PATTERN.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    return trimmed.replace(/\/+$/, "");
  } catch {
    return null;
  }
}
