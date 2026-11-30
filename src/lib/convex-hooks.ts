"use client";

import { useContext, useMemo } from "react";
import {
  useMutation,
  useQuery,
  type OptionalRestArgsOrSkip,
  type ReactMutation,
} from "convex/react";
import {
  getFunctionName,
  type FunctionReference,
  type FunctionReturnType,
} from "convex/server";
import { DemoStoreContext } from "./demo-store";

export function useAppQuery<Query extends FunctionReference<"query">>(
  query: Query,
  ...args: OptionalRestArgsOrSkip<Query>
): FunctionReturnType<Query> | undefined {
  const demoStore = useContext(DemoStoreContext);
  const rawArg = args[0];
  const isSkipped = rawArg === "skip";
  const queryArgs = (
    demoStore ? ["skip"] : args
  ) as OptionalRestArgsOrSkip<Query>;

  const convexResult = useQuery(query, ...queryArgs);

  if (demoStore) {
    if (isSkipped) return undefined;
    const normalizedArgs =
      typeof rawArg === "object" && rawArg !== null
        ? (rawArg as Record<string, unknown>)
        : {};
    return demoStore.runQuery(
      getFunctionName(query),
      normalizedArgs
    ) as FunctionReturnType<Query> | undefined;
  }

  return convexResult;
}

export function useAppMutation<Mutation extends FunctionReference<"mutation">>(
  mutation: Mutation
): ReactMutation<Mutation> {
  const demoStore = useContext(DemoStoreContext);
  const convexMutation = useMutation(mutation);
  const fnName = getFunctionName(mutation);

  return useMemo(() => {
    if (!demoStore) {
      return convexMutation;
    }

    const execute = ((args?: Record<string, unknown>) =>
      demoStore.runMutation(fnName, args ?? {})) as unknown as ReactMutation<Mutation>;

    execute.withOptimisticUpdate = () => execute;
    return execute;
  }, [convexMutation, demoStore, fnName]);
}
