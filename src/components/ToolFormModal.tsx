"use client";

import { useState, type FormEvent } from "react";
import { TOOL_VALIDATION_LIMITS } from "../../convex/lib/validation";
import { api, type Id } from "../lib/convex";
import { useAppMutation } from "../lib/convex-hooks";
import {
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
  type ToolCategory,
  type ToolCondition,
  extractErrorMessage,
} from "../lib/constants";
import { ErrorBanner } from "./ErrorBanner";
import { ModalDialog } from "./ModalDialog";

export interface EditableTool {
  _id: Id<"tools">;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
}

interface ToolFormModalProps {
  initialTool?: EditableTool | null;
  onClose: () => void;
  onSaved: () => void;
}

export function ToolFormModal({
  initialTool,
  onClose,
  onSaved,
}: ToolFormModalProps) {
  const createTool = useAppMutation(api.tools.create);
  const updateTool = useAppMutation(api.tools.update);
  const isEditing = Boolean(initialTool);

  const [name, setName] = useState(initialTool?.name ?? "");
  const [category, setCategory] = useState<ToolCategory>(
    initialTool?.category ?? "power_tools"
  );
  const [condition, setCondition] = useState<ToolCondition>(
    initialTool?.condition ?? "good"
  );
  const [description, setDescription] = useState(
    initialTool?.description ?? ""
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedDescription = description.trim();

    if (trimmedName.length < TOOL_VALIDATION_LIMITS.minNameLength) {
      setError(
        `Tool name must be at least ${TOOL_VALIDATION_LIMITS.minNameLength} characters.`
      );
      return;
    }
    if (trimmedName.length > TOOL_VALIDATION_LIMITS.maxNameLength) {
      setError(
        `Tool name cannot exceed ${TOOL_VALIDATION_LIMITS.maxNameLength} characters.`
      );
      return;
    }
    if (
      trimmedDescription.length < TOOL_VALIDATION_LIMITS.minDescriptionLength
    ) {
      setError(
        `Please add a brief description (at least ${TOOL_VALIDATION_LIMITS.minDescriptionLength} characters).`
      );
      return;
    }
    if (
      trimmedDescription.length > TOOL_VALIDATION_LIMITS.maxDescriptionLength
    ) {
      setError(
        `Tool description cannot exceed ${TOOL_VALIDATION_LIMITS.maxDescriptionLength} characters.`
      );
      return;
    }

    setSubmitting(true);
    try {
      if (initialTool) {
        await updateTool({
          toolId: initialTool._id,
          name: trimmedName,
          category,
          condition,
          description: trimmedDescription,
        });
      } else {
        await createTool({
          name: trimmedName,
          category,
          condition,
          description: trimmedDescription,
        });
      }
      onSaved();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      titleId="tool-form-title"
      title={isEditing ? "Edit tool listing" : "List a tool to lend"}
      closeLabel="Close tool form dialog"
      disabled={submitting}
      onClose={onClose}
      headerContent={
        <p className="mt-0.5 text-sm text-[#57534E]">
          Neighbors see your display name, condition, and availability.
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="tool-name"
              className="block text-xs font-medium text-[#1C1917]"
            >
              Tool name
            </label>
            <span className="font-mono text-[11px] tabular-nums text-[#78716C]">
              {name.length}/{TOOL_VALIDATION_LIMITS.maxNameLength}
            </span>
          </div>
          <input
            id="tool-name"
            type="text"
            required
            data-autofocus
            maxLength={TOOL_VALIDATION_LIMITS.maxNameLength}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g., DeWalt 20V Cordless Hammer Drill"
            className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="tool-category"
              className="block text-xs font-medium text-[#1C1917]"
            >
              Category
            </label>
            <select
              id="tool-category"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as ToolCategory)
              }
              className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917]"
            >
              {TOOL_CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="tool-condition"
              className="block text-xs font-medium text-[#1C1917]"
            >
              Condition
            </label>
            <select
              id="tool-condition"
              value={condition}
              onChange={(event) =>
                setCondition(event.target.value as ToolCondition)
              }
              className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917]"
            >
              {TOOL_CONDITIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="tool-description"
              className="block text-xs font-medium text-[#1C1917]"
            >
              Description &amp; accessories
            </label>
            <span className="font-mono text-[11px] tabular-nums text-[#78716C]">
              {description.length}/{TOOL_VALIDATION_LIMITS.maxDescriptionLength}
            </span>
          </div>
          <textarea
            id="tool-description"
            rows={3}
            required
            maxLength={TOOL_VALIDATION_LIMITS.maxDescriptionLength}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Include batteries, blades, safety notes, or porch pickup hours."
            className="mt-1 w-full rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C]"
          />
        </div>

        {error && (
          <ErrorBanner
            message={error}
            compact
            onDismiss={() => setError(null)}
          />
        )}

        <div className="flex items-center justify-end gap-2 border-t border-[#E7E5E4] pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F6]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting
              ? isEditing
                ? "Saving..."
                : "Publishing..."
              : isEditing
                ? "Save changes"
                : "Publish listing"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
