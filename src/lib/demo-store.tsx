"use client";

import {
  createContext,
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  daysBetweenUTC,
  isValidIsoDate,
  rangesOverlap,
  todayIsoDate,
  type AutomationEventSummary,
  type ToolCategory,
  type ToolCondition,
} from "./constants";
import type { Id } from "./convex";
import {
  buildInitialDemoState,
  getPersonaUser,
  type DemoAutomationEvent,
  type DemoPersona,
  type DemoState,
} from "./demo-seed";

export type { DemoPersona };

const MAX_LOAN_SPAN_DAYS = 30;
const MAX_NOTE_LENGTH = 500;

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

function applyDemoMutation(
  prev: DemoState,
  persona: DemoPersona,
  fnName: string,
  args: Record<string, unknown>
): { nextState: DemoState; result: unknown } {
  const currentUser = getPersonaUser(prev, persona);
  const todayUTC = todayIsoDate();
  const now = Date.now();

  switch (fnName) {
    case "users:syncCurrentUser":
      return { nextState: prev, result: currentUser?._id ?? null };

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
      const newId = `demo_tool_${prev.nextIdCounter}` as Id<"tools">;
      const nextState: DemoState = {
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
      };
      return { nextState, result: newId };
    }

    case "tools:update": {
      if (!currentUser) throw new Error("Sign in required.");
      const toolId = args.toolId as Id<"tools">;
      const tool = prev.tools.find((t) => t._id === toolId && !t.deletedAt);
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
      const nextState: DemoState = {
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
      };
      return { nextState, result: toolId };
    }

    case "tools:remove": {
      if (!currentUser) throw new Error("Sign in required.");
      const toolId = args.toolId as Id<"tools">;
      const tool = prev.tools.find((t) => t._id === toolId && !t.deletedAt);
      if (!tool) throw new Error("Tool not found.");
      if (tool.ownerId !== currentUser._id && currentUser.role !== "admin") {
        throw new Error("Only the tool owner or an admin can delete this tool.");
      }
      const hasApproved = prev.loans.some(
        (l) => l.toolId === toolId && l.status === "approved"
      );
      if (hasApproved) {
        throw new Error("Cannot remove a tool with an active approved loan.");
      }
      const pendingForTool = prev.loans.filter(
        (l) => l.toolId === toolId && l.status === "pending"
      );
      const declinedEvents: DemoAutomationEvent[] = pendingForTool.map(
        (loan, idx) => ({
          _id: `demo_evt_${prev.nextIdCounter + idx}` as Id<"automationEvents">,
          loanId: loan._id,
          eventType: "request_declined",
          idempotencyKey: `request_declined:${loan._id}`,
          source: "convex",
          deliveryStatus: "sent",
          summary: `Request declined because ${tool.name} was removed`,
          createdAt: now,
        })
      );
      const nextState: DemoState = {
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
      };
      return { nextState, result: toolId };
    }

    case "loans:requestBorrow": {
      if (!currentUser) throw new Error("Sign in required.");
      const toolId = args.toolId as Id<"tools">;
      const startDate = String(args.startDate ?? "");
      const endDate = String(args.endDate ?? "");

      const tool = prev.tools.find((t) => t._id === toolId && !t.deletedAt);
      if (!tool) throw new Error("Tool not found.");
      if (tool.ownerId === currentUser._id) {
        throw new Error("You cannot borrow your own tool.");
      }
      if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
        throw new Error("Dates must be valid YYYY-MM-DD calendar dates.");
      }
      if (startDate < todayUTC) {
        throw new Error("Start date cannot be in the past.");
      }
      if (endDate < startDate) {
        throw new Error("End date must be on or after start date.");
      }
      if (daysBetweenUTC(startDate, endDate) > MAX_LOAN_SPAN_DAYS) {
        throw new Error("Borrow window cannot exceed 30 days.");
      }

      let note: string | undefined;
      if (args.note !== undefined) {
        const trimmed = String(args.note).trim();
        if (trimmed.length > MAX_NOTE_LENGTH) {
          throw new Error("Note cannot exceed 500 characters.");
        }
        if (trimmed.length > 0) {
          note = trimmed;
        }
      }

      const approvedOverlap = prev.loans.some(
        (l) =>
          l.toolId === toolId &&
          l.status === "approved" &&
          rangesOverlap(l.startDate, l.endDate, startDate, endDate)
      );
      if (approvedOverlap) {
        throw new Error("Requested dates overlap an already approved loan.");
      }

      const pendingOverlap = prev.loans.some(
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

      const loanId = `demo_loan_${prev.nextIdCounter}` as Id<"loans">;
      const evtId =
        `demo_evt_${prev.nextIdCounter + 1}` as Id<"automationEvents">;

      const nextState: DemoState = {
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
            idempotencyKey: `request_created:${loanId}`,
            source: "convex",
            deliveryStatus: "sent",
            summary: `Requested ${tool.name} (${startDate} to ${endDate})`,
            createdAt: now,
          },
          ...prev.automationEvents,
        ],
      };
      return { nextState, result: loanId };
    }

    case "loans:approveRequest": {
      if (!currentUser) throw new Error("Sign in required.");
      const loanId = args.loanId as Id<"loans">;
      const loan = prev.loans.find((l) => l._id === loanId);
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

      const approvedLoans = prev.loans.filter(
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

      const evtId = `demo_evt_${prev.nextIdCounter}` as Id<"automationEvents">;
      const nextState: DemoState = {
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
            idempotencyKey: `request_approved:${loanId}`,
            source: "convex",
            deliveryStatus: "sent",
            summary: `Approved ${loan.toolNameSnapshot} (${loan.startDate} to ${loan.endDate})`,
            createdAt: now,
          },
          ...prev.automationEvents,
        ],
      };
      return { nextState, result: loanId };
    }

    case "loans:declineRequest": {
      if (!currentUser) throw new Error("Sign in required.");
      const loanId = args.loanId as Id<"loans">;
      const loan = prev.loans.find((l) => l._id === loanId);
      if (!loan) throw new Error("Loan request not found.");
      if (loan.ownerId !== currentUser._id) {
        throw new Error("Only the tool owner can decline this request.");
      }
      if (loan.status !== "pending") {
        throw new Error("Only pending requests can be declined.");
      }
      const evtId = `demo_evt_${prev.nextIdCounter}` as Id<"automationEvents">;
      const nextState: DemoState = {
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
            idempotencyKey: `request_declined:${loanId}`,
            source: "convex",
            deliveryStatus: "sent",
            summary: `Declined ${loan.toolNameSnapshot} (${loan.startDate} to ${loan.endDate})`,
            createdAt: now,
          },
          ...prev.automationEvents,
        ],
      };
      return { nextState, result: loanId };
    }

    case "loans:cancelRequest": {
      if (!currentUser) throw new Error("Sign in required.");
      const loanId = args.loanId as Id<"loans">;
      const loan = prev.loans.find((l) => l._id === loanId);
      if (!loan) throw new Error("Loan request not found.");
      if (loan.borrowerId !== currentUser._id) {
        throw new Error("Only the borrower can cancel this request.");
      }
      if (loan.status !== "pending") {
        throw new Error("Only pending requests can be cancelled.");
      }
      const nextState: DemoState = {
        ...prev,
        loans: prev.loans.map((l) =>
          l._id === loanId ? { ...l, status: "cancelled", updatedAt: now } : l
        ),
      };
      return { nextState, result: loanId };
    }

    case "loans:markReturned": {
      if (!currentUser) throw new Error("Sign in required.");
      const loanId = args.loanId as Id<"loans">;
      const loan = prev.loans.find((l) => l._id === loanId);
      if (!loan) throw new Error("Loan not found.");
      if (loan.ownerId !== currentUser._id && currentUser.role !== "admin") {
        throw new Error(
          "Only the tool owner or an admin can mark a loan returned."
        );
      }
      if (loan.status !== "approved") {
        throw new Error("Only approved loans can be marked returned.");
      }
      const evtId = `demo_evt_${prev.nextIdCounter}` as Id<"automationEvents">;
      const nextState: DemoState = {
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
            idempotencyKey: `loan_returned:${loanId}`,
            source: "convex",
            deliveryStatus: "sent",
            summary: `Marked ${loan.toolNameSnapshot} returned`,
            createdAt: now,
          },
          ...prev.automationEvents,
        ],
      };
      return { nextState, result: loanId };
    }

    case "admin:setTrustedLender": {
      if (currentUser?.role !== "admin") {
        throw new Error("Admin privileges required.");
      }
      const userId = args.userId as Id<"users">;
      const targetUser = prev.users.find((u) => u._id === userId);
      if (!targetUser) {
        throw new Error("User not found.");
      }
      const isTrustedLender = Boolean(args.isTrustedLender);
      const nextState: DemoState = {
        ...prev,
        users: prev.users.map((u) =>
          u._id === userId ? { ...u, isTrustedLender, updatedAt: now } : u
        ),
      };
      return { nextState, result: userId };
    }

    default:
      throw new Error(`Unknown demo mutation: ${fnName}`);
  }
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
  const stateRef = useRef<DemoState>(state);
  const personaRef = useRef<DemoPersona>(persona);

  const updatePersona = useCallback((nextPersona: DemoPersona) => {
    personaRef.current = nextPersona;
    setPersona(nextPersona);
  }, []);

  const resetDemo = useCallback(() => {
    const fresh = buildInitialDemoState();
    stateRef.current = fresh;
    setState(fresh);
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
                  .slice(0, 3)
                  .map((evt) => ({
                    _id: evt._id,
                    eventType: evt.eventType,
                    source: evt.source,
                    deliveryStatus: evt.deliveryStatus,
                    summary: evt.summary,
                    createdAt: evt.createdAt,
                  }));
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
                  .slice(0, 3)
                  .map((evt) => ({
                    _id: evt._id,
                    eventType: evt.eventType,
                    source: evt.source,
                    deliveryStatus: evt.deliveryStatus,
                    summary: evt.summary,
                    createdAt: evt.createdAt,
                  }));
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
          throw new Error(`Unknown demo query: ${fnName}`);
      }
    },
    [persona, state]
  );

  const runMutation = useCallback(
    async (fnName: string, args: Record<string, unknown>): Promise<unknown> => {
      const { nextState, result } = applyDemoMutation(
        stateRef.current,
        personaRef.current,
        fnName,
        args
      );
      stateRef.current = nextState;
      setState(nextState);
      return result;
    },
    []
  );

  const value = useMemo<DemoStoreValue>(
    () => ({
      persona,
      setPersona: updatePersona,
      resetDemo,
      runQuery,
      runMutation,
    }),
    [persona, resetDemo, runMutation, runQuery, updatePersona]
  );

  return (
    <DemoStoreContext.Provider value={value}>
      {children}
    </DemoStoreContext.Provider>
  );
}
