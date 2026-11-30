"use client";

import { useMemo, type ReactNode } from "react";
import { useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { SetupNotice } from "./SetupNotice";

interface ConvexClientProviderProps {
  children: ReactNode;
  convexUrl?: string;
  hasClerkKey?: boolean;
}

export function ConvexClientProvider({
  children,
  convexUrl,
  hasClerkKey = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
}: ConvexClientProviderProps) {
  const resolvedConvexUrl = convexUrl ?? process.env.NEXT_PUBLIC_CONVEX_URL ?? "";

  const convexClient = useMemo(() => {
    if (!resolvedConvexUrl) return null;
    return new ConvexReactClient(resolvedConvexUrl);
  }, [resolvedConvexUrl]);

  if (!hasClerkKey || !convexClient) {
    return (
      <SetupNotice
        missingClerk={!hasClerkKey}
        missingConvex={!convexClient}
      />
    );
  }

  return (
    <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}
