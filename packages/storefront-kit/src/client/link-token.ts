"use client";

import { useState } from "react";
import { useOnce } from "./store.js";

/**
 * Read the token of an email link, then remove it from the address so that it is neither
 * shared nor kept in the history.
 *
 * @returns The token; null without one, undefined until the page is ready.
 */
export function useLinkToken(): string | null | undefined {
  const [token, setToken] = useState<string | null>();
  useOnce(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token");
    if (value) window.history.replaceState(null, "", window.location.pathname);
    setToken(value);
  });
  return token;
}
