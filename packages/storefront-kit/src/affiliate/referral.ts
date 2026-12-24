/** Cookie that remembers an affiliate link, set only with marketing consent. */
export const REFERRAL_COOKIE = "moduler_ref";

/** @param value A handle from an address or a cookie. @returns It, when it is well formed. */
export function parseHandle(value: string | undefined): string | null {
  const handle = value?.toLowerCase();
  return handle && /^[a-z0-9-]{1,64}$/.test(handle) ? handle : null;
}
