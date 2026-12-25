import {
  addShippingMethodToCartWorkflow,
  createCartWorkflow,
  listShippingOptionsForCartWithPricingWorkflow,
} from "@medusajs/medusa/core-flows";
import type { CustomerAddressDTO, MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import { SUBJECT_KEY } from "../../lib/subject";
import { regionIds } from "../store/regions";

/** Marks the carts the store builds itself; nobody abandoned them. */
export const CART_KIND = "moduler_kind";

export interface AccountCartInput {
  customerId: string;
  /** The delivery address; the customer's default one when omitted. */
  addressId?: string;
  items: { variantId: string; quantity: number; unitPrice?: number }[];
  /** The supplier's shipping method; the cheapest one when omitted. */
  methodCode?: string;
  kind: "one-click" | "renewal";
  metadata?: Record<string, unknown>;
}

export interface CartSummary {
  id: string;
  currency_code: string;
  item_total: number;
  discount_total: number;
  shipping_total: number;
  tax_total: number;
  total: number;
  items: { title: string; variant_title: string; quantity: number; total: number }[];
  shipping_method: string;
  address: { name: string; address_1: string; postal_code: string; city: string; country: string };
}

interface ShippingOption {
  id: string;
  calculated_price?: { calculated_amount: number | null } | null;
  data?: { method_code?: string } | null;
}

/** Builds complete carts for signed-in customers, from their account. */
export class AccountCarts {
  /** @param container Medusa's container. @param config The regions. */
  constructor(
    private readonly container: MedusaContainer,
    private readonly config: Pick<StoreConfig, "regions" | "defaultLocale">,
  ) {}

  /**
   * Build a cart with its address and shipping method, ready to be paid.
   *
   * @param input What is bought, by whom.
   * @returns The totals shown to the customer.
   * @throws {MedusaError} If there is no address, no stock or no shipping method.
   */
  async build(input: AccountCartInput): Promise<CartSummary> {
    const { container } = this;
    const customers = container.resolve(Modules.CUSTOMER);
    const customer = await customers.retrieveCustomer(input.customerId, {
      relations: ["addresses"],
    });
    const address = pickAddress(customer.addresses, input.addressId);
    const region = this.config.regions.find(({ countries }) =>
      countries.includes(address.country_code ?? ""),
    );
    const regionId = region && (await regionIds(container)).get(region.id);
    if (!regionId) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The store does not ship there");
    }
    const [store] = await container.resolve(Modules.STORE).listStores();
    const { result: cart } = await createCartWorkflow(container).run({
      input: {
        region_id: regionId,
        sales_channel_id: store.default_sales_channel_id!,
        customer_id: customer.id,
        email: customer.email,
        locale: (customer.metadata?.locale as string | undefined) ?? region.defaultLocale,
        shipping_address: copyAddress(address),
        billing_address: copyAddress(address),
        items: input.items.map((item) => ({
          variant_id: item.variantId,
          quantity: item.quantity,
          ...(item.unitPrice !== undefined && { unit_price: item.unitPrice }),
        })),
        metadata: {
          ...input.metadata,
          [CART_KIND]: input.kind,
          ...(customer.metadata?.[SUBJECT_KEY] !== undefined && {
            [SUBJECT_KEY]: customer.metadata[SUBJECT_KEY],
          }),
        },
      },
    });
    await this.chooseShipping(cart.id, input.methodCode);
    return this.summarize(cart.id);
  }

  /**
   * Read the totals of a cart.
   *
   * @param cartId The cart.
   * @returns The summary.
   */
  async summarize(cartId: string): Promise<CartSummary> {
    const { data } = await this.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "cart",
      fields: [
        "id",
        "currency_code",
        "item_total",
        "discount_total",
        "shipping_total",
        "tax_total",
        "total",
        "items.*",
        "items.total",
        "shipping_methods.name",
        "shipping_address.*",
      ],
      filters: { id: cartId },
    });
    const cart = data[0] as unknown as Record<string, never> & {
      items: { product_title: string; variant_title: string; quantity: number; total: number }[];
      shipping_methods: { name: string }[];
      shipping_address: Record<string, string>;
    };
    const { shipping_address: address } = cart;
    return {
      id: cart.id,
      currency_code: cart.currency_code,
      item_total: Number(cart.item_total),
      discount_total: Number(cart.discount_total),
      shipping_total: Number(cart.shipping_total),
      tax_total: Number(cart.tax_total),
      total: Number(cart.total),
      items: cart.items.map((item) => ({
        title: item.product_title,
        variant_title: item.variant_title,
        quantity: Number(item.quantity),
        total: Number(item.total),
      })),
      shipping_method: cart.shipping_methods[0]?.name ?? "",
      address: {
        name: `${address.first_name ?? ""} ${address.last_name ?? ""}`.trim(),
        address_1: address.address_1,
        postal_code: address.postal_code,
        city: address.city,
        country: address.country_code,
      },
    };
  }

  /** @param cartId The cart. @param methodCode The wanted method; the cheapest when omitted. */
  private async chooseShipping(cartId: string, methodCode?: string): Promise<void> {
    const { result } = await listShippingOptionsForCartWithPricingWorkflow(this.container).run({
      input: { cart_id: cartId },
    });
    const options = (result as unknown as ShippingOption[])
      .filter((option) => typeof option.calculated_price?.calculated_amount === "number")
      .sort(
        (a, b) => a.calculated_price!.calculated_amount! - b.calculated_price!.calculated_amount!,
      );
    // A method the supplier dropped is replaced by the cheapest one.
    const option =
      options.find((candidate) => candidate.data?.method_code === methodCode) ?? options[0];
    if (!option) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "No shipping method for this address");
    }
    await addShippingMethodToCartWorkflow(this.container).run({
      input: { cart_id: cartId, options: [{ id: option.id }] },
    });
  }
}

/** @param addresses The customer's. @param id The wanted one. @returns It, or the default one. */
function pickAddress(addresses: CustomerAddressDTO[], id?: string): CustomerAddressDTO {
  const address = id
    ? addresses.find((candidate) => candidate.id === id)
    : addresses.find((candidate) => candidate.is_default_shipping);
  if (address) return address;
  throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Choose a delivery address first");
}

/** @param address A saved address. @returns The same address, for a cart. */
export function copyAddress(address: CustomerAddressDTO) {
  return {
    first_name: address.first_name ?? undefined,
    last_name: address.last_name ?? undefined,
    company: address.company ?? undefined,
    address_1: address.address_1 ?? undefined,
    address_2: address.address_2 ?? undefined,
    postal_code: address.postal_code ?? undefined,
    city: address.city ?? undefined,
    province: address.province ?? undefined,
    country_code: address.country_code ?? undefined,
    phone: address.phone ?? undefined,
  };
}
