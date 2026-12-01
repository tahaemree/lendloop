"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { api, type Id } from "../lib/convex";
import { useAppQuery } from "../lib/convex-hooks";
import { AdminPanelTab } from "./AdminPanelTab";
import { BrowseToolsTab } from "./BrowseToolsTab";
import { IncomingRequestsTab } from "./IncomingRequestsTab";
import { MyListingsTab } from "./MyListingsTab";
import { MyRequestsTab } from "./MyRequestsTab";
import { TrustedLenderBadge } from "./StatusBadges";
import { UserSync } from "./UserSync";
import { AlertCircle, RefreshCw } from "lucide-react";

type WorkspaceTab =
  | "all_tools"
  | "my_listings"
  | "my_requests"
  | "incoming_requests"
  | "admin_panel";

interface SyncedUser {
  _id: Id<"users">;
  displayName: string;
  role: "user" | "admin";
  isTrustedLender: boolean;
  createdAt: number;
}

function WorkspaceContent({ me }: { me: SyncedUser }) {
  const incomingRequests = useAppQuery(api.loans.listIncomingRequests, {});
  const myRequests = useAppQuery(api.loans.listMyRequests, {});

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("all_tools");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const pendingIncomingCount =
    incomingRequests?.filter((loan) => loan.status === "pending").length ?? 0;
  const overdueMyCount =
    myRequests?.filter((loan) => loan.isOverdue).length ?? 0;

  const isAdmin = me.role === "admin";

  const tabs: Array<{
    id: WorkspaceTab;
    label: string;
    badge?: number;
    badgeTone?: "amber" | "rose";
  }> = [
    { id: "all_tools", label: "All Tools" },
    { id: "my_listings", label: "My Listings" },
    {
      id: "my_requests",
      label: "My Requests",
      badge: overdueMyCount > 0 ? overdueMyCount : undefined,
      badgeTone: "rose",
    },
    {
      id: "incoming_requests",
      label: "Incoming Requests",
      badge: pendingIncomingCount > 0 ? pendingIncomingCount : undefined,
      badgeTone: "amber",
    },
    ...(isAdmin
      ? [{ id: "admin_panel" as const, label: "Admin Panel" }]
      : []),
  ];

  // Fallback safely if user lost admin role while viewing admin tab
  const currentTab: WorkspaceTab =
    activeTab === "admin_panel" && !isAdmin ? "all_tools" : activeTab;

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const nextTab = tabs[nextIndex];
      setActiveTab(nextTab.id);
      tabRefs.current[nextTab.id]?.focus();
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3 border-b border-[#E7E5E4] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
            Welcome back, {me.displayName}
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Browse available tools, manage your shed listings, and track active
            loans.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {me.isTrustedLender && <TrustedLenderBadge />}
          {isAdmin && (
            <span className="inline-flex items-center rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-0.5 font-mono text-xs font-medium text-[#1C1917]">
              Admin
            </span>
          )}
        </div>
      </div>

      <nav
        aria-label="Workspace sections"
        className="mt-6 sm:border-b sm:border-[#E7E5E4]"
      >
        <div role="tablist" className="flex flex-wrap gap-2 sm:gap-1">
          {tabs.map((tab, index) => {
            const isSelected = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`tab-${tab.id}`}
                role="tab"
                type="button"
                aria-selected={isSelected}
                aria-controls={`panel-${tab.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors sm:rounded-none sm:border-0 sm:border-b-2 sm:bg-transparent sm:px-4 sm:py-2.5 ${
                  isSelected
                    ? "border-[#C2410C] bg-[#FFF7ED] text-[#1C1917] sm:border-[#C2410C] sm:bg-transparent"
                    : "border-[#E7E5E4] bg-[#FFFFFF] text-[#57534E] hover:border-[#D6D3D1] hover:text-[#1C1917] sm:border-transparent sm:bg-transparent"
                }`}
              >
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums leading-none ${
                      tab.badgeTone === "rose"
                        ? "bg-[#FEF2F2] text-[#B91C1C]"
                        : "bg-[#FFFBEB] text-[#B45309]"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <div
        role="tabpanel"
        id={`panel-${currentTab}`}
        aria-labelledby={`tab-${currentTab}`}
        tabIndex={0}
        className="mt-6 focus:outline-none"
      >
        {currentTab === "all_tools" && (
          <BrowseToolsTab
            onManageListings={() => setActiveTab("my_listings")}
          />
        )}
        {currentTab === "my_listings" && (
          <MyListingsTab
            onViewIncoming={() => setActiveTab("incoming_requests")}
          />
        )}
        {currentTab === "my_requests" && (
          <MyRequestsTab onBrowseTools={() => setActiveTab("all_tools")} />
        )}
        {currentTab === "incoming_requests" && <IncomingRequestsTab />}
        {currentTab === "admin_panel" && isAdmin && <AdminPanelTab />}
      </div>
    </div>
  );
}

export function AuthenticatedWorkspace() {
  const me = useAppQuery(api.users.me, {});
  const [retryNonce, setRetryNonce] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);

  return (
    <>
      <UserSync retryNonce={retryNonce} onError={setSyncError} />

      {me === undefined || me === null ? (
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
          {syncError ? (
            <div
              role="alert"
              className="flex flex-col gap-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]"
                  aria-hidden="true"
                />
                <div>
                  <h1 className="text-sm font-semibold text-[#1C1917]">
                    Could not finish setting up your profile
                  </h1>
                  <p className="mt-1 text-sm text-[#B91C1C]">{syncError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSyncError(null);
                  setRetryNonce((prev) => prev + 1);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] sm:self-auto"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry setup
              </button>
            </div>
          ) : (
            <div
              aria-label="Setting up your neighborhood profile"
              className="space-y-6"
            >
              <div className="space-y-2 border-b border-[#E7E5E4] pb-6">
                <div className="h-7 w-64 animate-pulse rounded bg-[#E7E5E4]" />
                <p className="text-sm text-[#57534E]">
                  Setting up your neighborhood profile…
                </p>
              </div>
              <div className="h-10 w-full max-w-md animate-pulse rounded bg-[#F5F4F0]" />
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {[0, 1, 2].map((slot) => (
                  <div
                    key={slot}
                    className="h-44 animate-pulse rounded-xl border border-[#E7E5E4] bg-[#FFFFFF]"
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <WorkspaceContent me={me} />
      )}
    </>
  );
}
