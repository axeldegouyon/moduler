import type { Contact, ContactResolver, OutboundEvent } from "@modulerjs/config";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { SUBJECT_KEY } from "../../lib/subject";

interface CustomerRow {
  email: string;
  phone?: string | null;
  first_name?: string | null;
  metadata?: Record<string, unknown> | null;
}

/** Finds the email behind an event, from its order, cart, customer or visitor id. */
export class ContactDirectory implements ContactResolver {
  /** @param container Medusa's container. */
  constructor(private readonly container: MedusaContainer) {}

  /** @inheritdoc */
  async resolve(event: OutboundEvent): Promise<Contact | null> {
    const { order_id, cart_id } = event.properties as { order_id?: string; cart_id?: string };
    return (
      (order_id && (await this.fromDocument("order", order_id))) ||
      (cart_id && (await this.fromDocument("cart", cart_id))) ||
      (event.customerId && (await this.fromCustomer({ id: event.customerId }))) ||
      (await this.fromCustomer({ metadata: { [SUBJECT_KEY]: event.subjectId } }))
    );
  }

  /**
   * Read the contact of an order or a cart.
   *
   * @param entity Which one.
   * @param id Its id.
   * @returns The contact, or null without an email.
   */
  private async fromDocument(entity: "order" | "cart", id: string): Promise<Contact | null> {
    const { data } = await this.query().graph({
      entity,
      fields: ["email", "locale", "shipping_address.phone", "shipping_address.first_name"],
      filters: { id },
    });
    const [row] = data as {
      email?: string | null;
      locale?: string | null;
      shipping_address?: { phone?: string | null; first_name?: string | null } | null;
    }[];
    if (!row?.email) return null;
    return {
      email: row.email,
      phone: row.shipping_address?.phone,
      firstName: row.shipping_address?.first_name,
      locale: row.locale,
    };
  }

  /**
   * Read a customer, with or without an account.
   *
   * @param filters How to find the customer.
   * @returns The contact, or null when nobody matches.
   */
  private async fromCustomer(filters: Record<string, unknown>): Promise<Contact | null> {
    const { data } = await this.query().graph({
      entity: "customer",
      fields: ["email", "phone", "first_name", "metadata"],
      filters,
      pagination: { take: 1, order: { created_at: "DESC" } },
    });
    const [row] = data as unknown as CustomerRow[];
    if (!row?.email) return null;
    return {
      email: row.email,
      phone: row.phone,
      firstName: row.first_name,
      locale: (row.metadata?.locale as string | undefined) ?? null,
    };
  }

  /** @returns Medusa's query engine. */
  private query() {
    return this.container.resolve(ContainerRegistrationKeys.QUERY);
  }
}
