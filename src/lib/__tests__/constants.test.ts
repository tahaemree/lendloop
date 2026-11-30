import { describe, expect, it, vi } from "vitest";
import {
  daysBetweenUTC,
  extractErrorMessage,
  formatRelativeTime,
  rangesOverlap,
} from "../constants";

describe("constants helpers", () => {
  describe("extractErrorMessage", () => {
    it("extracts structured ConvexError data.message", () => {
      const err = {
        data: { code: "CONFLICT", message: "Dates overlap an approved loan." },
      };
      expect(extractErrorMessage(err)).toBe("Dates overlap an approved loan.");
    });

    it("extracts string ConvexError data", () => {
      expect(extractErrorMessage({ data: "USER_NOT_SYNCED" })).toBe(
        "USER_NOT_SYNCED"
      );
    });

    it("strips Convex wrapper prefixes from Error instances", () => {
      const err = new Error(
        "[CONVEX M(loans:requestBorrow)] [Request ID: abc123] Server Error Uncaught ConvexError: Borrow window cannot exceed 30 days."
      );
      expect(extractErrorMessage(err)).toBe(
        "Borrow window cannot exceed 30 days."
      );
    });

    it("falls back cleanly for unknown values", () => {
      expect(extractErrorMessage(null)).toBe(
        "Something went wrong. Please try again."
      );
      expect(extractErrorMessage("")).toBe(
        "Something went wrong. Please try again."
      );
    });
  });

  describe("daysBetweenUTC", () => {
    it("computes whole UTC calendar days accurately", () => {
      expect(daysBetweenUTC("2026-12-01", "2026-12-01")).toBe(0);
      expect(daysBetweenUTC("2026-12-01", "2026-12-04")).toBe(3);
      expect(daysBetweenUTC("2026-12-01", "2026-12-31")).toBe(30);
    });

    it("guards empty or malformed dates safely", () => {
      expect(daysBetweenUTC("", "2026-12-04")).toBe(0);
      expect(daysBetweenUTC("2026-12-01", "")).toBe(0);
      expect(daysBetweenUTC("not-a-date", "2026-12-04")).toBe(0);
    });
  });

  describe("rangesOverlap", () => {
    it("detects inclusive overlapping ranges and ignores disjoint ranges", () => {
      expect(
        rangesOverlap("2026-12-01", "2026-12-05", "2026-12-05", "2026-12-08")
      ).toBe(true);
      expect(
        rangesOverlap("2026-12-02", "2026-12-04", "2026-12-01", "2026-12-06")
      ).toBe(true);
      expect(
        rangesOverlap("2026-12-01", "2026-12-03", "2026-12-04", "2026-12-06")
      ).toBe(false);
    });
  });

  describe("formatRelativeTime", () => {
    it("formats minutes, hours, and days cleanly", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));

      const now = Date.now();
      expect(formatRelativeTime(now - 20_000)).toBe("just now");
      expect(formatRelativeTime(now - 5 * 60_000)).toBe("5m ago");
      expect(formatRelativeTime(now - 3 * 3_600_000)).toBe("3h ago");
      expect(formatRelativeTime(now - 24 * 3_600_000)).toBe("1 day ago");
      expect(formatRelativeTime(now - 4 * 24 * 3_600_000)).toBe("4 days ago");

      vi.useRealTimers();
    });
  });
});
