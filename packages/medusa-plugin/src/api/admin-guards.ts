import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { getRuntime } from "../runtime";
import { isAllowed } from "../services/accounts/permissions";
import { changedFields, describeChange } from "../services/logs/admin-change";

interface AuthContext {
  actor_type?: string;
  actor_id?: string;
  mfa_enabled?: boolean;
}

/** What the admin reads to show the profile, where a second factor is set up. None is about a customer. */
const OPEN_ADMIN_PATHS =
  /^\/admin\/(users\/me|moduler\/accounts\/me|feature-flags|modules|stores|search-indexes|cloud\/announcements|layouts\/[\w./-]+)$/;
const ACCEPT_INVITE = "/admin/invites/accept";

/** @param req A request. @returns Its path as it was sent, without the query. */
const pathOf = (req: MedusaRequest) => req.originalUrl.split("?")[0]!.replace(/(.)\/+$/, "$1");
const authOf = (req: MedusaRequest) =>
  (req as MedusaRequest & { auth_context?: AuthContext }).auth_context;

/** Refuse the admin to users who signed in without a second factor. */
export function requireSecondFactor(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  const auth = authOf(req);
  // Someone who accepts an invitation has no user yet; Medusa lets them do nothing else.
  if (auth?.actor_type !== "user" || !auth.actor_id || auth.mfa_enabled) return next();
  if (req.method === "GET" && OPEN_ADMIN_PATHS.test(pathOf(req))) return next();
  next(
    new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Set up a second factor in your profile, then sign in again",
    ),
  );
}

/** Refuse what the role of the operator does not cover. A secret key acts as the owner who made it. */
export async function requireRole(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): Promise<void> {
  const auth = authOf(req);
  if (auth?.actor_type !== "user" || !auth.actor_id) return next();
  const { accounts } = await getRuntime(req.scope);
  const role = await accounts.roleOf(auth.actor_id);
  const path = pathOf(req);
  const isProfile = role === null && req.method === "GET" && OPEN_ADMIN_PATHS.test(path);
  if (isProfile || isAllowed(role, req.method, path)) return next();
  next(new MedusaError(MedusaError.Types.FORBIDDEN, "Your role does not give access to this"));
}

/** Refuse an invitation that is accepted with another email than the one it was sent to. */
export async function checkInvite(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
): Promise<void> {
  const { email } = (req.body ?? {}) as { email?: unknown };
  const { accounts } = await getRuntime(req.scope);
  await accounts.checkInvite(
    String(req.query.token ?? ""),
    typeof email === "string" ? email : undefined,
  );
  next();
}

/** Tell the log what a change is about, when the names of the fields do not say enough. */
export function noteChanges(res: MedusaResponse, changes: string[]): void {
  res.locals.changes = changes;
}

/** Record who changed what in the admin, in Moduler's screens and in Medusa's. */
export function recordChanges(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
): void {
  const path = pathOf(req);
  const change = describeChange(req.method, path);
  if (!change || path === ACCEPT_INVITE) return next();
  const fields = changedFields(req.body);
  res.on("finish", async () => {
    const auth = authOf(req);
    if (!auth?.actor_id) return;
    const isUser = auth.actor_type === "user";
    const { logs, logger } = await getRuntime(req.scope);
    try {
      const [user] = isUser
        ? await req.scope.resolve(Modules.USER).listUsers({ id: auth.actor_id })
        : [];
      await logs.recordChange({
        actor_type: isUser ? "user" : "api-key",
        actor_id: auth.actor_id,
        actor_email: user?.email ?? null,
        action: change.action,
        resource_id: change.resourceId,
        changes: (res.locals.changes as string[] | undefined) ?? fields,
        outcome:
          res.statusCode < 400
            ? "DONE"
            : res.statusCode === 401 || res.statusCode === 403
              ? "REFUSED"
              : "FAILED",
      });
    } catch (error) {
      logger.error(`The activity log missed: ${change.action}: ${(error as Error).message}`);
    }
  });
  next();
}
