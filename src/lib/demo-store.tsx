"use client";

import {
  createContext,
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  daysBetweenUTC,
  rangesOverlap,
  todayIsoDate,
  type AutomationEventSummary,
  type LoanStatus,
  type ToolCategory,
  type ToolCondition,
} from "./constants";
import type { Id } from "./convex";

export type DemoPersona = "public" | "maya" | "samira";

interface DemoUser {
  _id: Id<"users">;
  displayName: string;
  role: "user" | "admin";
  isTrustedLender: boolean;
  createdAt: number;
  updatedAt: number;
}

interface DemoTool {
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

interface DemoLoan {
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

interface DemoAutomationEvent {
  _id: Id<"automationEvents">;
  loanId?: Id<"loans">;
  eventType:
    | "request_created"
    | "request_approved"
    | "request_declined"
    | "loan_returned"
    | "overdue_reminder_sent"
    | "automation_failed";
  idempotencyKey: string;
  source: "convex" | "n8n";
  deliveryStatus: "pending" | "sent" | "recorded" | "failed";
  summary: string;
  errorDetail?: string;
  createdAt: number;
}

interface DemoState {
  users: DemoUser[];
  tools: DemoTool[];
  loans: DemoLoan[];
  automationEvents: DemoAutomationEvent[];
  nextIdCounter: number;
}

export interface DemoStoreValue {
  persona: DemoPersona;
  setPersona: (persona: DemoPersona) => void;
  resetDemo: () => void;
  runQuery: (fnName: string, args: Record<string, unknown>) => unknown;
  runMutation: (
    fnName: string,
    args: Record<string, unknown>
  ) => Promise<unknown>;
}

export const DemoStoreContext = createContext<DemoStoreValue | null>(null);

function addUtcDays(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function buildInitialDemoState(): DemoState {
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
      idempotencyKey: "demo_evt_1",
      source: "convex",
      deliveryStatus: "sent",
      summary: "Request created for DeWalt 20V Cordless Hammer Drill",
      createdAt: now - 3 * 3_600_000,
    },
    {
      _id: "demo_evt_2" as Id<"automationEvents">,
      loanId: "demo_loan_overdue" as Id<"loans">,
      eventType: "overdue_reminder_sent",
      idempotencyKey: "demo_evt_2",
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
      idempotencyKey: "demo_evt_3",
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
      idempotencyKey: "demo_evt_4",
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

function getPersonaUser(
  state: DemoState,
  persona: DemoPersona
): DemoUser | null {
  if (persona === "public") return null;
  const targetId =
    persona === "samira" ? "demo_user_samira" : "demo_user_maya";
  return state.users.find((u) => u._id === targetId) ?? null;
}

export function DemoStoreProvider({
  initialPersona = "maya",
  children,
}: {
  initialPersona?: DemoPersona;
  children: ReactNode;
}) {
  const [persona, setPersona] = useState<DemoPersona>(initialPersona);
  const [state, setState] = useState<DemoState>(() => buildInitialDemoState());

  const resetDemo = useCallback(() => {
    setState(buildInitialDemoState());
  }, []);

  const runQuery = useCallback(
    (fnName: string, args: Record<string, unknown>): unknown => {
      const todayUTC = todayIsoDate();
      const currentUser = getPersonaUser(state, persona);
      const userMap = new Map(state.users.map((u) => [u._id, u]));

      switch (fnName) {
        case "users:me": {
          if (!currentUser) return null;
          return {
            _id: currentUser._id,
            displayName: currentUser.displayName,
            role: currentUser.role,
            isTrustedLender: currentUser.isTrustedLender,
            createdAt: currentUser.createdAt,
          };
        }

        case "tools:listPublicAvailable": {
          const activeTools = state.tools.filter((t) => !t.deletedAt);
          const approvedLoans = state.loans.filter(
            (l) => l.status === "approved" && l.startDate <= todayUTC
          );
          const busyIds = new Set(approvedLoans.map((l) => l.toolId));
          return activeTools
            .filter((t) => !busyIds.has(t._id))
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((t) => ({
              _id: t._id,
              name: t.name,
              category: t.category,
            }));
        }

        case "tools:listBrowse": {
          if (!currentUser) return [];
          const category = args.category as ToolCategory | undefined;
          const onlyAvailable = args.onlyAvailable === true;
          const searchLower =
            typeof args.search === "string"
              ? args.search.trim().toLowerCase()
              : "";

          const approvedLoans = state.loans.filter(
            (l) => l.status === "approved"
          );

          return state.tools
            .filter((t) => !t.deletedAt)
            .filter((t) => (category ? t.category === category : true))
            .filter((t) =>
              searchLower
                ? t.name.toLowerCase().includes(searchLower) ||
                  t.description.toLowerCase().includes(searchLower)
                : true
            )
            .map((tool) => {
              const toolApproved = approvedLoans.filter(
                (l) => l.toolId === tool._id
              );
              const isAvailableToday = !toolApproved.some(
                (l) => l.startDate <= todayUTC
              );
              const hasOverdueLoan = toolApproved.some(
                (l) => l.endDate < todayUTC
              );
              const activeApprovedRanges = toolApproved
                .map((l) => ({ startDate: l.startDate, endDate: l.endDate }))
                .sort((a, b) => a.startDate.localeCompare(b.startDate));
              const owner = userMap.get(tool.ownerId);

              return {
                _id: tool._id,
                name: tool.name,
                category: tool.category,
                condition: tool.condition,
                description: tool.description,
                isAvailableToday,
                hasOverdueLoan,
                activeApprovedRanges,
                owner: {
                  _id: tool.ownerId,
                  displayName: owner?.displayName ?? "Neighbor",
                  isTrustedLender: owner?.isTrustedLender ?? false,
                },
                isOwnTool: tool.ownerId === currentUser._id,
                createdAt: tool.createdAt,
              };
            })
            .filter((item) => (onlyAvailable ? item.isAvailableToday : true))
            .sort((a, b) => b.createdAt - a.createdAt);
        }

        case "tools:listMine": {
          if (!currentUser) return [];
          return state.tools
            .filter((t) => !t.deletedAt && t.ownerId === currentUser._id)
            .map((tool) => {
              const toolPending = state.loans.filter(
                (l) => l.toolId === tool._id && l.status === "pending"
              );
              const toolApproved = state.loans.filter(
                (l) => l.toolId === tool._id && l.status === "approved"
              );
              return {
                _id: tool._id,
                ownerId: tool.ownerId,
                name: tool.name,
                category: tool.category,
                condition: tool.condition,
                description: tool.description,
                createdAt: tool.createdAt,
                updatedAt: tool.updatedAt,
                pendingCount: toolPending.length,
                approvedCount: toolApproved.length,
                isAvailableToday: !toolApproved.some(
                  (l) => l.startDate <= todayUTC
                ),
              };
            })
            .sort((a, b) => b.createdAt - a.createdAt);
        }

        case "loans:listMyRequests": {
          if (!currentUser) return [];
          return state.loans
            .filter((l) => l.borrowerId === currentUser._id)
            .map((loan) => {
              const owner = userMap.get(loan.ownerId);
              const recentAutomationEvents: AutomationEventSummary[] =
                state.automationEvents
                  .filter((e) => e.loanId === loan._id)
                  .sort((a, b) => b.createdAt - a.createdAt)
                  .slice(0, 3);
              return {
                ...loan,
                ownerDisplayName: owner?.displayName ?? "Neighbor",
                ownerIsTrustedLender: owner?.isTrustedLender ?? false,
                isOverdue:
                  loan.status === "approved" && loan.endDate < todayUTC,
                recentAutomationEvents,
              };
            })
            .sort((a, b) => b.createdAt - a.createdAt);
        }

        case "loans:listIncomingRequests": {
          if (!currentUser) return [];
          return state.loans
            .filter((l) => l.ownerId === currentUser._id)
            .map((loan) => {
              const borrower = userMap.get(loan.borrowerId);
              const recentAutomationEvents: AutomationEventSummary[] =
                state.automationEvents
                  .filter((e) => e.loanId === loan._id)
                  .sort((a, b) => b.createdAt - a.createdAt)
                  .slice(0, 3);
              return {
                ...loan,
                borrowerDisplayName: borrower?.displayName ?? "Neighbor",
                isOverdue:
                  loan.status === "approved" && loan.endDate < todayUTC,
                recentAutomationEvents,
              };
            })
            .sort((a, b) => b.createdAt - a.createdAt);
        }

        case "admin:listUsers": {
          if (currentUser?.role !== "admin") return [];
          return [...state.users]
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((u) => ({
              _id: u._id,
              displayName: u.displayName,
              role: u.role,
              isTrustedLender: u.isTrustedLender,
              createdAt: u.createdAt,
              updatedAt: u.updatedAt,
            }));
        }

        case "admin:listAllLoans": {
          if (currentUser?.role !== "admin") return [];
          return [...state.loans]
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((loan) => ({
              ...loan,
              ownerDisplayName:
                userMap.get(loan.ownerId)?.displayName ?? "Neighbor",
              borrowerDisplayName:
                userMap.get(loan.borrowerId)?.displayName ?? "Neighbor",
              isOverdue:
                loan.status === "approved" && loan.endDate < todayUTC,
            }));
        }

        case "admin:listAutomationEvents": {
          if (currentUser?.role !== "admin") return [];
          const limit =
            typeof args.limit === "number" ? Math.max(1, args.limit) : 50;
          return [...state.automationEvents]
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, limit);
        }

        default:
          return undefined;
      }
    },
    [persona, state]
  );

  const runMutation = useCallback(
    async (fnName: string, args: Record<string, unknown>): Promise<unknown> => {
      const currentUser = getPersonaUser(state, persona);
      const todayUTC = todayIsoDate();
      const now = Date.now();

      switch (fnName) {
        case "users:syncCurrentUser":
          return currentUser?._id ?? null;

        case "tools:create": {
          if (!currentUser) throw new Error("Sign in required.");
          const name = String(args.name ?? "").trim();
          const description = String(args.description ?? "").trim();
          if (name.length < 2 || name.length > 80) {
            throw new Error("Tool name must be between 2 and 80 characters.");
          }
          if (description.length < 3 || description.length > 500) {
            throw new Error(
              "Tool description must be between 3 and 500 characters."
            );
          }
          const newId =
            `demo_tool_${state.nextIdCounter}` as Id<"tools">;
          setState((prev) => ({
            ...prev,
            nextIdCounter: prev.nextIdCounter + 1,
            tools: [
              {
                _id: newId,
                ownerId: currentUser._id,
                name,
                category: args.category as ToolCategory,
                condition: args.condition as ToolCondition,
                description,
                createdAt: now,
                updatedAt: now,
              },
              ...prev.tools,
            ],
          }));
          return newId;
        }

        case "tools:update": {
          if (!currentUser) throw new Error("Sign in required.");
          const toolId = args.toolId as Id<"tools">;
          const tool = state.tools.find((t) => t._id === toolId && !t.deletedAt);
          if (!tool) throw new Error("Tool not found.");
          if (tool.ownerId !== currentUser._id) {
            throw new Error("Only the tool owner can edit this tool.");
          }
          const name = String(args.name ?? "").trim();
          const description = String(args.description ?? "").trim();
          if (name.length < 2 || name.length > 80) {
            throw new Error("Tool name must be between 2 and 80 characters.");
          }
          if (description.length < 3 || description.length > 500) {
            throw new Error(
              "Tool description must be between 3 and 500 characters."
            );
          }
          setState((prev) => ({
            ...prev,
            tools: prev.tools.map((t) =>
              t._id === toolId
                ? {
                    ...t,
                    name,
                    category: args.category as ToolCategory,
                    condition: args.condition as ToolCondition,
                    description,
                    updatedAt: now,
                  }
                : t
            ),
          }));
          return toolId;
        }

        case "tools:remove": {
          if (!currentUser) throw new Error("Sign in required.");
          const toolId = args.toolId as Id<"tools">;
          const tool = state.tools.find((t) => t._id === toolId && !t.deletedAt);
          if (!tool) throw new Error("Tool not found.");
          if (tool.ownerId !== currentUser._id && currentUser.role !== "admin") {
            throw new Error("Only the tool owner or an admin can delete this tool.");
          }
          const hasApproved = state.loans.some(
            (l) => l.toolId === toolId && l.status === "approved"
          );
          if (hasApproved) {
            throw new Error("Cannot remove a tool with an active approved loan.");
          }
          const pendingForTool = state.loans.filter(
            (l) => l.toolId === toolId && l.status === "pending"
          );
          const declinedEvents: DemoAutomationEvent[] = pendingForTool.map(
            (loan, idx) => {
              const evtId =
                `demo_evt_${state.nextIdCounter + idx}` as Id<"automationEvents">;
              return {
                _id: evtId,
                loanId: loan._id,
                eventType: "request_declined",
                idempotencyKey: `request_declined:${loan._id}`,
                source: "convex",
                deliveryStatus: "sent",
                summary: `Request declined because ${tool.name} was removed`,
                createdAt: now,
              };
            }
          );
          setState((prev) => ({
            ...prev,
            nextIdCounter: prev.nextIdCounter + pendingForTool.length,
            tools: prev.tools.map((t) =>
              t._id === toolId ? { ...t, deletedAt: now, updatedAt: now } : t
            ),
            loans: prev.loans.map((l) =>
              l.toolId === toolId && l.status === "pending"
                ? { ...l, status: "declined", updatedAt: now }
                : l
            ),
            automationEvents: [...declinedEvents, ...prev.automationEvents],
          }));
          return toolId;
        }

        case "loans:requestBorrow": {
          if (!currentUser) throw new Error("Sign in required.");
          const toolId = args.toolId as Id<"tools">;
          const startDate = String(args.startDate ?? "");
          const endDate = String(args.endDate ?? "");
          const note =
            typeof args.note === "string" && args.note.trim().length > 0
              ? args.note.trim()
              : undefined;

          const tool = state.tools.find((t) => t._id === toolId && !t.deletedAt);
          if (!tool) throw new Error("Tool not found.");
          if (tool.ownerId === currentUser._id) {
            throw new Error("You cannot borrow your own tool.");
          }
          if (startDate < todayUTC) {
            throw new Error("Start date cannot be in the past.");
          }
          if (endDate < startDate) {
            throw new Error("End date must be on or after start date.");
          }
          if (daysBetweenUTC(startDate, endDate) > 30) {
            throw new Error("Borrow window cannot exceed 30 days.");
          }

          const approvedOverlap = state.loans.some(
            (l) =>
              l.toolId === toolId &&
              l.status === "approved" &&
              rangesOverlap(l.startDate, l.endDate, startDate, endDate)
          );
          if (approvedOverlap) {
            throw new Error("Requested dates overlap an already approved loan.");
          }

          const pendingOverlap = state.loans.some(
            (l) =>
              l.toolId === toolId &&
              l.borrowerId === currentUser._id &&
              l.status === "pending" &&
              rangesOverlap(l.startDate, l.endDate, startDate, endDate)
          );
          if (pendingOverlap) {
            throw new Error(
              "You already have a pending request overlapping these dates."
            );
          }

          const loanId =
            `demo_loan_${state.nextIdCounter}` as Id<"loans">;
          const evtId =
            `demo_evt_${state.nextIdCounter + 1}` as Id<"automationEvents">;

          setState((prev) => ({
            ...prev,
            nextIdCounter: prev.nextIdCounter + 2,
            loans: [
              {
                _id: loanId,
                toolId,
                toolNameSnapshot: tool.name,
                ownerId: tool.ownerId,
                borrowerId: currentUser._id,
                startDate,
                endDate,
                status: "pending",
                note,
                reminderCount: 0,
                createdAt: now,
                updatedAt: now,
              },
              ...prev.loans,
            ],
            automationEvents: [
              {
                _id: evtId,
                loanId,
                eventType: "request_created",
                idempotencyKey: evtId,
                source: "convex",
                deliveryStatus: "sent",
                summary: `Requested ${tool.name} (${startDate} to ${endDate})`,
                createdAt: now,
              },
              ...prev.automationEvents,
            ],
          }));
          return loanId;
        }

        case "loans:approveRequest": {
          if (!currentUser) throw new Error("Sign in required.");
          const loanId = args.loanId as Id<"loans">;
          const loan = state.loans.find((l) => l._id === loanId);
          if (!loan) throw new Error("Loan request not found.");
          if (loan.ownerId !== currentUser._id) {
            throw new Error("Only the tool owner can approve this request.");
          }
          if (loan.status !== "pending") {
            throw new Error("Only pending requests can be approved.");
          }
          if (loan.endDate < todayUTC) {
            throw new Error(
              "Cannot approve a request whose return date has already passed."
            );
          }

          const approvedLoans = state.loans.filter(
            (l) => l.toolId === loan.toolId && l.status === "approved"
          );
          if (
            approvedLoans.some((existing) =>
              rangesOverlap(
                existing.startDate,
                existing.endDate,
                loan.startDate,
                loan.endDate
              )
            )
          ) {
            throw new Error("Another approved loan overlaps these dates.");
          }
          if (approvedLoans.some((existing) => existing.endDate < todayUTC)) {
            throw new Error(
              "Cannot approve while an overdue loan for this tool remains unreturned."
            );
          }

          const evtId =
            `demo_evt_${state.nextIdCounter}` as Id<"automationEvents">;
          setState((prev) => ({
            ...prev,
            nextIdCounter: prev.nextIdCounter + 1,
            loans: prev.loans.map((l) =>
              l._id === loanId
                ? {
                    ...l,
                    status: "approved",
                    approvedAt: now,
                    updatedAt: now,
                  }
                : l
            ),
            automationEvents: [
              {
                _id: evtId,
                loanId,
                eventType: "request_approved",
                idempotencyKey: evtId,
                source: "convex",
                deliveryStatus: "sent",
                summary: `Approved ${loan.toolNameSnapshot} (${loan.startDate} to ${loan.endDate})`,
                createdAt: now,
              },
              ...prev.automationEvents,
            ],
          }));
          return loanId;
        }

        case "loans:declineRequest": {
          if (!currentUser) throw new Error("Sign in required.");
          const loanId = args.loanId as Id<"loans">;
          const loan = state.loans.find((l) => l._id === loanId);
          if (!loan) throw new Error("Loan request not found.");
          if (loan.ownerId !== currentUser._id) {
            throw new Error("Only the tool owner can decline this request.");
          }
          if (loan.status !== "pending") {
            throw new Error("Only pending requests can be declined.");
          }
          const evtId =
            `demo_evt_${state.nextIdCounter}` as Id<"automationEvents">;
          setState((prev) => ({
            ...prev,
            nextIdCounter: prev.nextIdCounter + 1,
            loans: prev.loans.map((l) =>
              l._id === loanId ? { ...l, status: "declined", updatedAt: now } : l
            ),
            automationEvents: [
              {
                _id: evtId,
                loanId,
                eventType: "request_declined",
                idempotencyKey: evtId,
                source: "convex",
                deliveryStatus: "sent",
                summary: `Declined ${loan.toolNameSnapshot} (${loan.startDate} to ${loan.endDate})`,
                createdAt: now,
              },
              ...prev.automationEvents,
            ],
          }));
          return loanId;
        }

        case "loans:cancelRequest": {
          if (!currentUser) throw new Error("Sign in required.");
          const loanId = args.loanId as Id<"loans">;
          const loan = state.loans.find((l) => l._id === loanId);
          if (!loan) throw new Error("Loan request not found.");
          if (loan.borrowerId !== currentUser._id) {
            throw new Error("Only the borrower can cancel this request.");
          }
          if (loan.status !== "pending") {
            throw new Error("Only pending requests can be cancelled.");
          }
          setState((prev) => ({
            ...prev,
            loans: prev.loans.map((l) =>
              l._id === loanId ? { ...l, status: "cancelled", updatedAt: now } : l
            ),
          }));
          return loanId;
        }

        case "loans:markReturned": {
          if (!currentUser) throw new Error("Sign in required.");
          const loanId = args.loanId as Id<"loans">;
          const loan = state.loans.find((l) => l._id === loanId);
          if (!loan) throw new Error("Loan not found.");
          if (loan.ownerId !== currentUser._id) {
            throw new Error("Only the tool owner can mark this loan returned.");
          }
          if (loan.status !== "approved") {
            throw new Error("Only approved loans can be marked returned.");
          }
          const evtId =
            `demo_evt_${state.nextIdCounter}` as Id<"automationEvents">;
          setState((prev) => ({
            ...prev,
            nextIdCounter: prev.nextIdCounter + 1,
            loans: prev.loans.map((l) =>
              l._id === loanId
                ? {
                    ...l,
                    status: "returned",
                    returnedAt: now,
                    updatedAt: now,
                  }
                : l
            ),
            automationEvents: [
              {
                _id: evtId,
                loanId,
                eventType: "loan_returned",
                idempotencyKey: evtId,
                source: "convex",
                deliveryStatus: "sent",
                summary: `Returned ${loan.toolNameSnapshot}`,
                createdAt: now,
              },
              ...prev.automationEvents,
            ],
          }));
          return loanId;
        }

        case "admin:setTrustedLender": {
          if (currentUser?.role !== "admin") {
            throw new Error("Admin privileges required.");
          }
          const userId = args.userId as Id<"users">;
          const targetUser = state.users.find((u) => u._id === userId);
          if (!targetUser) {
            throw new Error("User not found.");
          }
          const isTrustedLender = Boolean(args.isTrustedLender);
          setState((prev) => ({
            ...prev,
            users: prev.users.map((u) =>
              u._id === userId
                ? { ...u, isTrustedLender, updatedAt: now }
                : u
            ),
          }));
          return userId;
        }

        default:
          return null;
      }
    },
    [persona, state]
  );

  const value = useMemo<DemoStoreValue>(
    () => ({
      persona,
      setPersona,
      resetDemo,
      runQuery,
      runMutation,
    }),
    [persona, resetDemo, runMutation, runQuery]
  );

  return (
    <DemoStoreContext.Provider value={value}>
      {children}
    </DemoStoreContext.Provider>
  );
}
