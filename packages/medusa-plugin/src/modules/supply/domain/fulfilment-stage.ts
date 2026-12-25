import type { FulfilmentStage, SupplierOrderSnapshot } from "@modulerjs/config";

const PROGRESS: readonly FulfilmentStage[] = ["RECEIVED", "PREPARING", "SHIPPED", "DELIVERED"];

/**
 * Tell whether an order can move to a stage. Stages only move forward, and an order
 * can be cancelled until it is shipped.
 *
 * @param from The current stage, or null before the supplier accepted the order.
 * @param to The next stage.
 * @returns True when the move is allowed.
 */
export function canMoveTo(from: FulfilmentStage | null, to: FulfilmentStage): boolean {
  if (from === "CANCELLED") return false;
  if (to === "CANCELLED") {
    return from === null || PROGRESS.indexOf(from) < PROGRESS.indexOf("SHIPPED");
  }
  return from === null || PROGRESS.indexOf(to) > PROGRESS.indexOf(from);
}

export interface StageState {
  stage: FulfilmentStage | null;
  onHold: boolean;
}

export interface StageChange {
  /** The stage newly reached, or null when progress did not change. */
  stage: FulfilmentStage | null;
  onHold: boolean;
  /** True only when the hold starts, so that the operator is alerted once. */
  holdStarted: boolean;
}

/**
 * Work out what a supplier snapshot changes on an order.
 *
 * @param current The order's stage and hold flag.
 * @param snapshot The supplier's view of the order.
 * @returns The change; a late or repeated snapshot changes nothing.
 */
export function applySnapshot(
  current: StageState,
  snapshot: Pick<SupplierOrderSnapshot, "stage" | "onHold">,
): StageChange {
  const reached = snapshot.stage && canMoveTo(current.stage, snapshot.stage);
  return {
    stage: reached ? snapshot.stage! : null,
    onHold: snapshot.onHold,
    holdStarted: snapshot.onHold && !current.onHold,
  };
}
