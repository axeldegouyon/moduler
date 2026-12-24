export const HANDOFF_STATUSES = ["PENDING", "SUBMITTED", "IN_MANUAL_QUEUE", "CANCELLED"] as const;
export type HandoffStatus = (typeof HANDOFF_STATUSES)[number];

/** Failed attempts after which an order goes to the manual queue. */
export const MAX_HANDOFF_ATTEMPTS = 3;

const ALLOWED: Record<HandoffStatus, readonly HandoffStatus[]> = {
  PENDING: ["SUBMITTED", "IN_MANUAL_QUEUE", "CANCELLED"],
  IN_MANUAL_QUEUE: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["CANCELLED"],
  CANCELLED: [],
};

/** Raised when a supplier order is asked for a transition its status does not allow. */
export class HandoffTransitionError extends Error {
  /**
   * @param from The current status.
   * @param to The refused status.
   */
  constructor(from: HandoffStatus, to: HandoffStatus) {
    super(`A supplier order cannot go from ${from} to ${to}`);
    this.name = "HandoffTransitionError";
  }
}

/**
 * Check a hand-off transition.
 *
 * @param from The current status.
 * @param to The requested status.
 * @returns The requested status.
 * @throws {HandoffTransitionError} If the transition is not allowed.
 */
export function transitionHandoff(from: HandoffStatus, to: HandoffStatus): HandoffStatus {
  if (!ALLOWED[from].includes(to)) throw new HandoffTransitionError(from, to);
  return to;
}
