export type ToolCategory =
  | "power_tools"
  | "garden"
  | "kitchen"
  | "camping"
  | "other";

export type ToolCondition = "like_new" | "good" | "fair";

export type LoanStatus =
  | "pending"
  | "approved"
  | "declined"
  | "cancelled"
  | "returned";

export interface ApprovedRange {
  startDate: string;
  endDate: string;
}

export interface AutomationEventSummary {
  _id?: string;
  eventType?: string;
  type?: string;
  source?: string;
  status?: string;
  deliveryStatus?: string;
  summary?: string;
  errorDetail?: string;
  errorMessage?: string;
  httpStatus?: number;
  createdAt?: number;
  sentAt?: number;
}

export const TOOL_CATEGORIES: ReadonlyArray<{
  value: ToolCategory;
  label: string;
}> = [
  { value: "power_tools", label: "Power Tools" },
  { value: "garden", label: "Garden" },
  { value: "kitchen", label: "Kitchen" },
  { value: "camping", label: "Camping" },
  { value: "other", label: "Other" },
];

export const TOOL_CONDITIONS: ReadonlyArray<{
  value: ToolCondition;
  label: string;
}> = [
  { value: "like_new", label: "Like New" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
];

export function getCategoryLabel(category: ToolCategory | string): string {
  const match = TOOL_CATEGORIES.find((item) => item.value === category);
  return match ? match.label : "Other";
}

export function getConditionLabel(condition: ToolCondition | string): string {
  const match = TOOL_CONDITIONS.find((item) => item.value === condition);
  return match ? match.label : condition;
}

export function getLoanStatusLabel(status: LoanStatus | string): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "approved":
      return "Approved";
    case "declined":
      return "Declined";
    case "cancelled":
      return "Cancelled";
    case "returned":
      return "Returned";
    default:
      return status;
  }
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function daysBetweenUTC(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function rangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  return startA <= endB && startB <= endA;
}

export function formatRelativeTime(timestampMs: number): string {
  const diffMs = Date.now() - timestampMs;
  if (diffMs < 0) return "just now";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "1 day ago";
  if (days < 30) return `${days} days ago`;
  return new Date(timestampMs).toISOString().slice(0, 10);
}

export function formatTimestamp(timestampMs: number): string {
  const date = new Date(timestampMs);
  const isoDate = date.toISOString().slice(0, 10);
  const time = date.toISOString().slice(11, 16);
  return `${isoDate} ${time} UTC`;
}

export function extractErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (
      typeof data === "object" &&
      data !== null &&
      "message" in data &&
      typeof (data as { message?: unknown }).message === "string"
    ) {
      return (data as { message: string }).message;
    }
    if (typeof data === "string" && data.trim().length > 0) {
      return data.trim();
    }
  }
  if (error instanceof Error) {
    // Strip Convex wrapper prefix if present for clean user-facing errors
    const cleaned = error.message
      .replace(/^\[CONVEX [^\]]+\]\s*/i, "")
      .replace(/^\[Request ID: [^\]]+\]\s*/i, "")
      .replace(/^Server Error\s*/i, "")
      .replace(/^Uncaught (?:ConvexError|Error):\s*/i, "")
      .trim();
    return cleaned || "Something went wrong. Please try again.";
  }
  if (typeof error === "string" && error.trim().length > 0) {
    return error.trim();
  }
  return "Something went wrong. Please try again.";
}
