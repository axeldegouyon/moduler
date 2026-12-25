import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import type { OutboundEvent } from "@modulerjs/config";
import type CustomerOrdersModuleService from "../../modules/orders/service";
import type SupplyModuleService from "../../modules/supply/service";
import type { OrderReader } from "../store/order-reader";

/** Reads what the emails about an order show beyond the order itself. */
export class OrderEmailDetails {
  /**
   * @param container Medusa's container.
   * @param supply The supplier orders.
   * @param customerOrders The withdrawal statements.
   * @param orders Reads the titles of the items.
   */
  constructor(
    private readonly container: MedusaContainer,
    private readonly supply: Pick<SupplyModuleService, "listSupplierOrders">,
    private readonly customerOrders: CustomerOrdersModuleService,
    private readonly orders: Pick<OrderReader, "read">,
  ) {}

  /**
   * Read the parcels, the delivery estimate and, when the event is one, the withdrawal.
   *
   * @param event The event the email is about.
   * @param orderId The order.
   * @returns The properties of the email.
   */
  async read(event: OutboundEvent, orderId: string): Promise<Record<string, unknown>> {
    const [supplierOrder] = await this.supply.listSupplierOrders(
      { order_id: orderId },
      { relations: ["shipments"] },
    );
    return {
      trackings: (supplierOrder?.shipments ?? []).map((shipment) => ({
        carrier: shipment.carrier,
        number: shipment.tracking_number,
        url: shipment.tracking_url,
      })),
      estimated_from: supplierOrder?.estimated_delivery_from,
      estimated_to: supplierOrder?.estimated_delivery_to,
      ...(event.name === "order.withdrawn" &&
        (await this.withdrawal(String(event.properties.withdrawal_id)))),
    };
  }

  /**
   * Record that a withdrawal was acknowledged, once its email is accepted.
   *
   * @param event The event of the email.
   */
  async onSent(event: OutboundEvent): Promise<void> {
    if (event.name !== "order.withdrawn") return;
    await this.customerOrders.updateWithdrawalStatements({
      id: String(event.properties.withdrawal_id),
      acknowledged_at: new Date(),
    });
  }

  /**
   * Describe a withdrawal for its acknowledgement.
   *
   * @param withdrawalId The statement.
   * @returns The items, the date and time it was submitted, and how to return them.
   */
  private async withdrawal(withdrawalId: string): Promise<Record<string, unknown>> {
    const statement = await this.customerOrders.retrieveWithdrawalStatement(withdrawalId, {
      relations: ["lines"],
    });
    const order = await this.orders.read(statement.order_id);
    const [opened] = await this.container
      .resolve(Modules.ORDER)
      .listReturns({ order_id: statement.order_id } as never, {
        order: { created_at: "DESC" },
        take: 1,
      });
    return {
      return_instructions: opened?.metadata?.instructions ?? null,
      withdrawn_by: statement.customer_name,
      withdrawn_at: statement.submitted_at,
      withdrawn_items: statement.lines.map((line) => ({
        title: order?.lines.find(({ id }) => id === line.order_line_item_id)?.title ?? "",
        quantity: line.quantity,
      })),
    };
  }
}
