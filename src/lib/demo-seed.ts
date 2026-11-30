import {
  todayIsoDate,
  type AutomationDeliveryStatus,
  type AutomationEventType,
  type AutomationSource,
  type LoanStatus,
  type ToolCategory,
  type ToolCondition,
} from "./constants";
import type { Id } from "./convex";

export type DemoPersona = "public" | "maya" | "samira";

export interface DemoUser {
  _id: Id<"users">;
  displayName: string;
  role: "user" | "admin";
  isTrustedLender: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface DemoTool {
  _id: Id<"tools">;
  ownerId: Id<"users">;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
  deletedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface DemoLoan {
  _id: Id<"loans">;
  toolId: Id<"tools">;
  toolNameSnapshot: string;
  ownerId: Id<"users">;
  borrowerId: Id<"users">;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  note?: string;
  approvedAt?: number;
  returnedAt?: number;
  lastReminderSentAt?: number;
  reminderCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface DemoAutomationEvent {
  _id: Id<"automationEvents">;
  loanId?: Id<"loans">;
  eventType: AutomationEventType;
  idempotencyKey: string;
  source: AutomationSource;
  deliveryStatus: AutomationDeliveryStatus;
  summary: string;
  errorDetail?: string;
  createdAt: number;
}

export interface DemoState {
  users: DemoUser[];
  tools: DemoTool[];
  loans: DemoLoan[];
  automationEvents: DemoAutomationEvent[];
  nextIdCounter: number;
}

export function addUtcDays(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function getPersonaUser(
  state: DemoState,
  persona: DemoPersona
): DemoUser | null {
  if (persona === "public") return null;
  const targetId =
    persona === "samira" ? "demo_user_samira" : "demo_user_maya";
  return state.users.find((u) => u._id === targetId) ?? null;
}

export function buildInitialDemoState(): DemoState {
  const now = Date.now();
  const today = todayIsoDate();

  const users: DemoUser[] = [
    {
      _id: "demo_user_maya" as Id<"users">,
      displayName: "Maya Chen",
      role: "user",
      isTrustedLender: true,
      createdAt: now - 30 * 86_400_000,
      updatedAt: now - 2 * 86_400_000,
    },
    {
      _id: "demo_user_samira" as Id<"users">,
      displayName: "Samira Patel",
      role: "admin",
      isTrustedLender: true,
      createdAt: now - 45 * 86_400_000,
      updatedAt: now - 1 * 86_400_000,
    },
    {
      _id: "demo_user_devon" as Id<"users">,
      displayName: "Devon Brooks",
      role: "user",
      isTrustedLender: false,
      createdAt: now - 14 * 86_400_000,
      updatedAt: now - 3 * 86_400_000,
    },
    {
      _id: "demo_user_omar" as Id<"users">,
      displayName: "Omar Hassan",
      role: "user",
      isTrustedLender: true,
      createdAt: now - 22 * 86_400_000,
      updatedAt: now - 5 * 86_400_000,
    },
  ];

  const tools: DemoTool[] = [
    {
      _id: "demo_tool_drill" as Id<"tools">,
      ownerId: "demo_user_maya" as Id<"users">,
      name: "DeWalt 20V Cordless Hammer Drill",
      category: "power_tools",
      condition: "like_new",
      description:
        "Includes two 5.0Ah batteries, charger, and masonry bit set. Porch pickup after 5 PM.",
      createdAt: now - 10 * 86_400_000,
      updatedAt: now - 10 * 86_400_000,
    },
    {
      _id: "demo_tool_saw" as Id<"tools">,
      ownerId: "demo_user_devon" as Id<"users">,
      name: 'Makita 7-1/4" Circular Saw',
      category: "power_tools",
      condition: "good",
      description:
        "Fresh 24-tooth framing blade installed. Please bring your own safety glasses.",
      createdAt: now - 9 * 86_400_000,
      updatedAt: now - 9 * 86_400_000,
    },
    {
      _id: "demo_tool_loppers" as Id<"tools">,
      ownerId: "demo_user_samira" as Id<"users">,
      name: "Fiskars PowerGear Telescoping Loppers",
      category: "garden",
      condition: "like_new",
      description:
        "Extends to 36 inches for overhead branches up to 2 inches thick.",
      createdAt: now - 8 * 86_400_000,
      updatedAt: now - 8 * 86_400_000,
    },
    {
      _id: "demo_tool_dutch_oven" as Id<"tools">,
      ownerId: "demo_user_omar" as Id<"users">,
      name: "Lodge 6-Quart Enameled Dutch Oven",
      category: "kitchen",
      condition: "good",
      description:
        "Great for sourdough loaves or weekend braises. Hand-wash only, please.",
      createdAt: now - 7 * 86_400_000,
      updatedAt: now - 7 * 86_400_000,
    },
    {
      _id: "demo_tool_lantern" as Id<"tools">,
      ownerId: "demo_user_maya" as Id<"users">,
      name: "Black Diamond Apollo Camp Lantern",
      category: "camping",
      condition: "fair",
      description:
        "Rechargeable 250-lumen lantern with foldout legs and USB charging port.",
      createdAt: now - 6 * 86_400_000,
      updatedAt: now - 6 * 86_400_000,
    },
    {
      _id: "demo_tool_ladder" as Id<"tools">,
      ownerId: "demo_user_omar" as Id<"users">,
      name: "Werner 8-Foot Fiberglass Step Ladder",
      category: "other",
      condition: "good",
      description:
        "Type IA 300 lb rating. Fits cleanly in most station wagons or roof racks.",
      createdAt: now - 5 * 86_400_000,
      updatedAt: now - 5 * 86_400_000,
    },
  ];

  const loans: DemoLoan[] = [
    {
      _id: "demo_loan_overdue" as Id<"loans">,
      toolId: "demo_tool_dutch_oven" as Id<"tools">,
      toolNameSnapshot: "Lodge 6-Quart Enameled Dutch Oven",
      ownerId: "demo_user_omar" as Id<"users">,
      borrowerId: "demo_user_maya" as Id<"users">,
      startDate: addUtcDays(today, -6),
      endDate: addUtcDays(today, -2),
      status: "approved",
      note: "Baking two sourdough boules for the street potluck.",
      approvedAt: now - 7 * 86_400_000,
      lastReminderSentAt: now - 14 * 3_600_000,
      reminderCount: 2,
      createdAt: now - 7 * 86_400_000,
      updatedAt: now - 14 * 3_600_000,
    },
    {
      _id: "demo_loan_incoming_pending" as Id<"loans">,
      toolId: "demo_tool_drill" as Id<"tools">,
      toolNameSnapshot: "DeWalt 20V Cordless Hammer Drill",
      ownerId: "demo_user_maya" as Id<"users">,
      borrowerId: "demo_user_devon" as Id<"users">,
      startDate: addUtcDays(today, 3),
      endDate: addUtcDays(today, 5),
      status: "pending",
      note: "Hanging floating shelves in our hallway this weekend.",
      reminderCount: 0,
      createdAt: now - 3 * 3_600_000,
      updatedAt: now - 3 * 3_600_000,
    },
    {
      _id: "demo_loan_incoming_approved" as Id<"loans">,
      toolId: "demo_tool_lantern" as Id<"tools">,
      toolNameSnapshot: "Black Diamond Apollo Camp Lantern",
      ownerId: "demo_user_maya" as Id<"users">,
      borrowerId: "demo_user_samira" as Id<"users">,
      startDate: addUtcDays(today, 0),
      endDate: addUtcDays(today, 2),
      status: "approved",
      note: "Overnight coastal campout — returning Sunday evening.",
      approvedAt: now - 1 * 86_400_000,
      reminderCount: 0,
      createdAt: now - 2 * 86_400_000,
      updatedAt: now - 1 * 86_400_000,
    },
    {
      _id: "demo_loan_my_pending" as Id<"loans">,
      toolId: "demo_tool_loppers" as Id<"tools">,
      toolNameSnapshot: "Fiskars PowerGear Telescoping Loppers",
      ownerId: "demo_user_samira" as Id<"users">,
      borrowerId: "demo_user_maya" as Id<"users">,
      startDate: addUtcDays(today, 4),
      endDate: addUtcDays(today, 6),
      status: "pending",
      note: "Trimming back the fig tree overhanging our alley fence.",
      reminderCount: 0,
      createdAt: now - 5 * 3_600_000,
      updatedAt: now - 5 * 3_600_000,
    },
    {
      _id: "demo_loan_saw_booked" as Id<"loans">,
      toolId: "demo_tool_saw" as Id<"tools">,
      toolNameSnapshot: 'Makita 7-1/4" Circular Saw',
      ownerId: "demo_user_devon" as Id<"users">,
      borrowerId: "demo_user_samira" as Id<"users">,
      startDate: addUtcDays(today, 0),
      endDate: addUtcDays(today, 2),
      status: "approved",
      approvedAt: now - 2 * 86_400_000,
      reminderCount: 0,
      createdAt: now - 3 * 86_400_000,
      updatedAt: now - 2 * 86_400_000,
    },
    {
      _id: "demo_loan_returned" as Id<"loans">,
      toolId: "demo_tool_ladder" as Id<"tools">,
      toolNameSnapshot: "Werner 8-Foot Fiberglass Step Ladder",
      ownerId: "demo_user_omar" as Id<"users">,
      borrowerId: "demo_user_maya" as Id<"users">,
      startDate: addUtcDays(today, -12),
      endDate: addUtcDays(today, -10),
      status: "returned",
      approvedAt: now - 13 * 86_400_000,
      returnedAt: now - 10 * 86_400_000,
      reminderCount: 0,
      createdAt: now - 13 * 86_400_000,
      updatedAt: now - 10 * 86_400_000,
    },
  ];

  const automationEvents: DemoAutomationEvent[] = [
    {
      _id: "demo_evt_1" as Id<"automationEvents">,
      loanId: "demo_loan_incoming_pending" as Id<"loans">,
      eventType: "request_created",
      idempotencyKey: "request_created:demo_loan_incoming_pending",
      source: "convex",
      deliveryStatus: "sent",
      summary: "Request created for DeWalt 20V Cordless Hammer Drill",
      createdAt: now - 3 * 3_600_000,
    },
    {
      _id: "demo_evt_2" as Id<"automationEvents">,
      loanId: "demo_loan_overdue" as Id<"loans">,
      eventType: "overdue_reminder_sent",
      idempotencyKey: "overdue_reminder_sent:demo_loan_overdue",
      source: "n8n",
      deliveryStatus: "recorded",
      summary:
        "Overdue reminder #2 recorded for Lodge 6-Quart Enameled Dutch Oven",
      createdAt: now - 14 * 3_600_000,
    },
    {
      _id: "demo_evt_3" as Id<"automationEvents">,
      loanId: "demo_loan_incoming_approved" as Id<"loans">,
      eventType: "automation_failed",
      idempotencyKey: "automation_failed:demo_loan_incoming_approved",
      source: "n8n",
      deliveryStatus: "failed",
      summary:
        "Webhook delivery failed for Black Diamond Apollo Camp Lantern",
      errorDetail: "HTTP 502 Bad Gateway from notification sink",
      createdAt: now - 18 * 3_600_000,
    },
    {
      _id: "demo_evt_4" as Id<"automationEvents">,
      loanId: "demo_loan_returned" as Id<"loans">,
      eventType: "loan_returned",
      idempotencyKey: "loan_returned:demo_loan_returned",
      source: "convex",
      deliveryStatus: "sent",
      summary: "Marked returned: Werner 8-Foot Fiberglass Step Ladder",
      createdAt: now - 10 * 86_400_000,
    },
  ];

  return {
    users,
    tools,
    loans,
    automationEvents,
    nextIdCounter: 100,
  };
}
