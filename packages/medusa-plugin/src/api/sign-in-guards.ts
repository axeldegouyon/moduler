import { setTimeout as sleep } from "node:timers/promises";
import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { originOf } from "../lib/http";
import { getBaseConfig, getRuntime } from "../runtime";
import type { Attempt, GuardedArea } from "../services/accounts/sign-in-guard";
import type { AuthEntry } from "../services/logs/activity-log";

type Outcome = AuthEntry["outcome"];

/** @param req A request. @param field A field of its body. @returns Its text, if it is one. */
function textOf(req: MedusaRequest, field: string): string | undefined {
  const value = ((req.body ?? {}) as Record<string, unknown>)[field];
  return typeof value === "string" ? value : undefined;
}

/** Answer that the address must wait. */
function refuse(res: MedusaResponse, seconds: number): void {
  res.setHeader("retry-after", String(seconds));
  const minutes = Math.ceil(seconds / 60);
  const wait = seconds < 60 ? `${seconds} seconds` : `${minutes} minute${minutes > 1 ? "s" : ""}`;
  res.status(429).json({ type: "too_many_requests", message: `Try again in ${wait}` });
}

/**
 * Make an address that fails too often wait before it tries again.
 *
 * @param area What is guessed.
 * @param onEnd Told how each attempt ended.
 * @returns The middleware.
 */
function slowDown(
  area: GuardedArea,
  onEnd?: (req: MedusaRequest, outcome: Outcome) => Promise<void>,
) {
  return async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const { guard, logger } = await getRuntime(req.scope);
    const attempt: Attempt = { area, ip: req.ip ?? "", email: textOf(req, "email") };
    const { refusedForSeconds, holdSeconds } = await guard.enter(attempt);
    if (refusedForSeconds > 0) {
      refuse(res, refusedForSeconds);
      await onEnd?.(req, "DELAYED");
      return;
    }
    if (holdSeconds > 0) await sleep(holdSeconds * 1000);
    // Before the answer leaves, so that the next attempt already counts this one.
    const end = res.end.bind(res) as (...args: unknown[]) => MedusaResponse;
    res.end = ((...args: unknown[]) => {
      const hasFailed = res.statusCode >= 400 && res.statusCode < 500;
      void Promise.all([
        hasFailed ? undefined : guard.release(attempt),
        res.statusCode < 500 && onEnd?.(req, hasFailed ? "FAILED" : "SUCCEEDED"),
      ])
        .catch((error: Error) => logger.error(`An attempt was not recorded: ${error.message}`))
        .finally(() => end(...args));
      return res;
    }) as typeof res.end;
    next();
  };
}

/** Slow down people who guess order numbers. */
export const slowLookups = slowDown("lookup");

/** Slow down people who guess the password of an operator, and record every sign-in. */
export const slowPasswords = slowDown("sign-in", async (req, outcome) => {
  const { logs } = await getRuntime(req.scope);
  await logs.recordSignIn({
    actor_type: "user",
    method: "PASSWORD",
    outcome,
    email: textOf(req, "email"),
    ...originOf(req),
  });
});

/** Slow down people who guess the second factor. Medusa also limits the attempts per account. */
export const slowSecondFactors = slowDown("sign-in", async (req, outcome) => {
  const { logs } = await getRuntime(req.scope);
  const { auth_context } = req as MedusaRequest & {
    auth_context?: { auth_identity_id?: string };
  };
  const identity = auth_context?.auth_identity_id;
  const [provider] = identity
    ? await req.scope
        .resolve(Modules.AUTH)
        .listProviderIdentities({ auth_identity_id: identity, provider: "emailpass" } as never)
    : [];
  await logs.recordSignIn({
    actor_type: "user",
    method: "SECOND_FACTOR",
    outcome,
    email: provider?.entity_id,
    ...originOf(req),
  });
});

/** Medusa also signs in with a GET, which would go around the limits. */
export function onlyPost(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction): void {
  if (req.method === "POST") return next();
  next(new MedusaError(MedusaError.Types.NOT_FOUND, "Not found"));
}

/** Send a limited number of password links to one email, and answer the same thing to everyone. */
export async function limitPasswordLinks(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
): Promise<void> {
  const { guard, logs } = await getRuntime(req.scope);
  const email = textOf(req, "identifier");
  const isAccepted = email === undefined || (await guard.mayEmail(email));
  await logs.recordSignIn({
    actor_type: "user",
    method: "PASSWORD_RESET",
    outcome: isAccepted ? "SUCCEEDED" : "DELAYED",
    email,
    ...originOf(req),
  });
  if (isAccepted) return next();
  res.sendStatus(201);
}

/** Record that an operator chose a new password. */
export function recordPasswordChange(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  res.on("finish", async () => {
    const { logs } = await getRuntime(req.scope);
    await logs.recordSignIn({
      actor_type: "user",
      method: "PASSWORD_CHANGE",
      outcome: res.statusCode < 400 ? "SUCCEEDED" : "FAILED",
      email: (req as MedusaRequest & { reset_password_entity_id?: string })
        .reset_password_entity_id,
      ...originOf(req),
    });
  });
  next();
}

/** Refuse short passwords to operators, the only accounts that have one. */
export function strongPassword(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  const { adminPasswordLength } = getBaseConfig(req.scope).security;
  if ((textOf(req, "password")?.length ?? 0) >= adminPasswordLength) return next();
  next(
    new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Choose a password of at least ${adminPasswordLength} characters`,
    ),
  );
}
