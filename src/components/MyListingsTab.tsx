"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api, type Id } from "../lib/convex";
import { useAppMutation, useAppQuery } from "../lib/convex-hooks";
import { extractErrorMessage } from "../lib/constants";
import { ErrorBanner } from "./ErrorBanner";
import { StatusBanner } from "./StatusBanner";
import {
  AvailabilityBadge,
  CategoryBadge,
  ConditionBadge,
} from "./StatusBadges";
import { ToolFormModal, type EditableTool } from "./ToolFormModal";

interface MyListingsTabProps {
  onViewIncoming?: () => void;
}

export function MyListingsTab({ onViewIncoming }: MyListingsTabProps) {
  const listings = useAppQuery(api.tools.listMine, {});
  const removeTool = useAppMutation(api.tools.remove);

  const [isCreating, setIsCreating] = useState(false);
  const [editingTool, setEditingTool] = useState<EditableTool | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<Id<"tools"> | null>(
    null
  );
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const cancelConfirmRef = useRef<HTMLButtonElement | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const pendingRestoreFocusIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (confirmDeleteId) {
      pendingRestoreFocusIdRef.current = null;
      cancelConfirmRef.current?.focus();
    } else if (pendingRestoreFocusIdRef.current) {
      const restoreId = pendingRestoreFocusIdRef.current;
      pendingRestoreFocusIdRef.current = null;
      triggerRefs.current[restoreId]?.focus();
    }
  }, [confirmDeleteId]);

  async function handleConfirmDelete(toolId: Id<"tools">, toolName: string) {
    setError(null);
    setStatusMessage(null);
    setBusyIds((prev) => new Set(prev).add(toolId));
    try {
      await removeTool({ toolId });
      setConfirmDeleteId(null);
      setStatusMessage(`Removed "${toolName}" from neighborhood listings.`);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(toolId);
        return next;
      });
    }
  }

  return (
    <section aria-labelledby="my-listings-heading" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="my-listings-heading"
            className="text-base font-semibold text-[#1C1917]"
          >
            Tools you share with neighbors
          </h2>
          <p className="text-sm text-[#57534E]">
            Keep condition notes and descriptions current so pickups go
            smoothly.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setStatusMessage(null);
            setIsCreating(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          List a Tool
        </button>
      </div>

      {statusMessage && (
        <StatusBanner
          message={statusMessage}
          onDismiss={() => setStatusMessage(null)}
        />
      )}

      {error && (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      )}

      {listings === undefined ? (
        <div
          aria-label="Loading your listings"
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          {[0, 1].map((slot) => (
            <div
              key={slot}
              className="h-44 animate-pulse rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5"
            />
          ))}
        </div>
      ) : listings.length === 0 ? (
        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-10 text-center">
          <p className="text-sm font-semibold text-[#1C1917]">
            You haven&apos;t listed any tools yet
          </p>
          <p className="mt-1 text-sm text-[#57534E]">
            Add a drill, garden trimmer, or camping lantern to share with your
            block.
          </p>
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            List your first tool
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {listings.map((tool) => {
            const isConfirming = confirmDeleteId === tool._id;
            const isDeleting = busyIds.has(tool._id);

            return (
              <li
                key={tool._id}
                className="flex flex-col justify-between rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-semibold text-[#1C1917]">
                      {tool.name}
                    </h3>
                    <AvailabilityBadge
                      isAvailableToday={tool.isAvailableToday}
                    />
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <CategoryBadge category={tool.category} />
                    <ConditionBadge condition={tool.condition} />
                  </div>

                  <p className="mt-3 text-sm leading-6 text-[#57534E]">
                    {tool.description}
                  </p>
                </div>

                <div className="mt-5 space-y-2.5 border-t border-[#E7E5E4] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums text-[#57534E]">
                      {tool.pendingCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => onViewIncoming?.()}
                          className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 font-medium text-[#B45309] transition-colors hover:bg-[#FEF3C7]"
                        >
                          {tool.pendingCount} pending
                        </button>
                      ) : (
                        <span>0 pending</span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{tool.approvedCount} active loans</span>
                    </div>

                    {isConfirming ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handleConfirmDelete(tool._id, tool.name)
                          }
                          disabled={isDeleting}
                          className="rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-50"
                        >
                          {isDeleting ? "Removing..." : "Confirm delete"}
                        </button>
                        <button
                          ref={cancelConfirmRef}
                          type="button"
                          onClick={() => {
                            pendingRestoreFocusIdRef.current = tool._id;
                            setConfirmDeleteId(null);
                          }}
                          disabled={isDeleting}
                          className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#FAF9F6]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setStatusMessage(null);
                            setEditingTool({
                              _id: tool._id,
                              name: tool.name,
                              category: tool.category,
                              condition: tool.condition,
                              description: tool.description,
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          ref={(el) => {
                            triggerRefs.current[tool._id] = el;
                          }}
                          type="button"
                          disabled={tool.approvedCount > 0}
                          onClick={() => setConfirmDeleteId(tool._id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>

                  {tool.approvedCount > 0 && (
                    <p className="text-xs text-[#57534E]">
                      Active approved loan must finish before deleting
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {isCreating && (
        <ToolFormModal
          onClose={() => setIsCreating(false)}
          onSaved={() => {
            setIsCreating(false);
            setStatusMessage("Tool listing published.");
          }}
        />
      )}

      {editingTool && (
        <ToolFormModal
          initialTool={editingTool}
          onClose={() => setEditingTool(null)}
          onSaved={() => {
            setEditingTool(null);
            setStatusMessage("Listing changes saved.");
          }}
        />
      )}
    </section>
  );
}
