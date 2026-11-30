"use client";

import { useEffect, useRef } from "react";
import { api } from "../lib/convex";
import { useAppMutation } from "../lib/convex-hooks";
import { extractErrorMessage } from "../lib/constants";

interface UserSyncProps {
  retryNonce?: number;
  onError?: (message: string | null) => void;
}

export function UserSync({ retryNonce = 0, onError }: UserSyncProps) {
  const syncCurrentUser = useAppMutation(api.users.syncCurrentUser);
  const completedNonceRef = useRef<number | null>(null);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    if (completedNonceRef.current === retryNonce) return;
    onErrorRef.current?.(null);

    let cancelled = false;
    void syncCurrentUser({})
      .then(() => {
        completedNonceRef.current = retryNonce;
        if (!cancelled) {
          onErrorRef.current?.(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          onErrorRef.current?.(extractErrorMessage(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [retryNonce, syncCurrentUser]);

  return null;
}
