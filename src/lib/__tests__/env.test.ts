import { describe, expect, it } from "vitest";
import { isConfiguredClerkKey, parseValidConvexUrl } from "../env";

describe("env helpers", () => {
  describe("isConfiguredClerkKey", () => {
    it("rejects empty and placeholder Clerk keys", () => {
      expect(isConfiguredClerkKey(undefined)).toBe(false);
      expect(isConfiguredClerkKey("")).toBe(false);
      expect(isConfiguredClerkKey("   ")).toBe(false);
      expect(isConfiguredClerkKey("pk_test_replace_me")).toBe(false);
      expect(isConfiguredClerkKey("sk_test_replace_me")).toBe(false);
      expect(isConfiguredClerkKey("pk_test_...")).toBe(false);
      expect(isConfiguredClerkKey("pk_live_your_key_here")).toBe(false);
      expect(isConfiguredClerkKey("pk_test_short")).toBe(false);
    });

    it("accepts properly formatted non-placeholder Clerk keys including Base64 + and / characters", () => {
      expect(isConfiguredClerkKey("pk_test_Y2xlcmsuZXhhbXBsZS5jb20k")).toBe(
        true
      );
      expect(isConfiguredClerkKey("pk_test_Y2xlcms+Zm9vL2Jhcg==")).toBe(true);
      expect(isConfiguredClerkKey("sk_live_abc+123/456=789$")).toBe(true);
    });
  });

  describe("parseValidConvexUrl", () => {
    it("rejects empty, placeholder, and non-HTTP URLs", () => {
      expect(parseValidConvexUrl(undefined)).toBeNull();
      expect(parseValidConvexUrl("")).toBeNull();
      expect(
        parseValidConvexUrl("https://your-deployment.convex.cloud")
      ).toBeNull();
      expect(parseValidConvexUrl("not-a-url")).toBeNull();
      expect(parseValidConvexUrl("ftp://convex.cloud")).toBeNull();
    });

    it("normalizes trailing slashes for valid Convex URLs", () => {
      expect(parseValidConvexUrl("https://bright-otter-123.convex.cloud/")).toBe(
        "https://bright-otter-123.convex.cloud"
      );
      expect(parseValidConvexUrl("http://127.0.0.1:3210")).toBe(
        "http://127.0.0.1:3210"
      );
    });
  });
});
