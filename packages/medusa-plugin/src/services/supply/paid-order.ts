import type { SupplierRecipient } from "@modulerjs/config";

/** What routing needs to know about a paid order. */
export interface PaidOrder {
  id: string;
  number: number;
  currencyCode: string;
  subjectId: string;
  customerId: string | null;
  /** Code of the supplier's method chosen at checkout. */
  shippingMethodCode: string;
  productIds: string[];
  itemsTotal: number;
  weightG: number;
  recipient: SupplierRecipient;
  /** One entry per variant to ship; a bundle has one entry per component. */
  items: { lineItemId: string; variantId: string; quantity: number }[];
}

/** Reads orders for the supply services. */
export interface PaidOrderReader {
  /** @param orderId The order. @returns The order, or null when it does not exist. */
  read(orderId: string): Promise<PaidOrder | null>;
}
