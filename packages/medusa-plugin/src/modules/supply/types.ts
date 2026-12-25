import type { FulfilmentStage, SupplierOrderSnapshot } from "@modulerjs/config";
import type { DateRange } from "./domain/delivery-estimator";

export type StageSource = "callback" | "poll" | "operator";

export interface PlaceSupplierOrderInput {
  orderId: string;
  shippingMethodId: string;
  shippingCost: number;
  currencyCode: string;
  estimate: DateRange;
  idempotencyKey: string;
  lines: {
    orderLineItemId: string;
    supplierProductId: string;
    quantity: number;
    unitCost: number;
    currencyCode: string;
  }[];
}

export interface ApplySnapshotInput {
  supplierOrderId: string;
  snapshot: SupplierOrderSnapshot;
  source: StageSource;
  operatorId?: string;
}

export interface SnapshotOutcome {
  orderId: string;
  /** The stage newly reached, or null when progress did not change. */
  stage: FulfilmentStage | null;
  holdStarted: boolean;
  newTrackingNumbers: string[];
}

export interface RateChange {
  methodCode: string;
  countryCode: string;
  weightFromG: number;
  previousCost: number;
  newCost: number;
  changePercent: number;
}

export interface SyncReport {
  methods: number;
  rates: number;
  /** Changes above the store's alert threshold. */
  alerts: RateChange[];
}
