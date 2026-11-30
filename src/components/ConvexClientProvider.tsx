"use client";

import { useMemo, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { isConfiguredClerkKey, parseValidConvexUrl } from "../lib/env";
import { SetupNotice } from "./SetupNotice";

interface ConvexClientProviderProps {
  children: ReactNode;
  convexUrl?: string;
  hasClerkKey?: boolean;
}

export function ConvexClientProvider({
  children,
  convexUrl,
  hasClerkKey = isConfiguredClerkKey(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  ),
}: ConvexClientProviderProps) {
  const pathname = usePathname();
  const isDemoRoute = pathname?.startsWith("/demo") ?? false;

  const resolvedConvexUrl = parseValidConvexUrl(
    convexUrl ?? process.env.NEXT_PUBLIC_CONVEX_URL
  );

  const convexClient = useMemo(() => {
    if (!resolvedConvexUrl) return null;
    return new ConvexReactClient(resolvedConvexUrl);
  }, [resolvedConvexUrl]);

  if (isDemoRoute) {
    return <>{children}</>;
  }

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
