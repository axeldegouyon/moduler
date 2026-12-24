import type { Address, Cart } from "./types.js";

/** What the kit reads of a Medusa cart. */
export const CART_FIELDS =
  "id,currency_code,email,region_id,completed_at,metadata,item_total,item_subtotal,discount_total,shipping_total,tax_total,total,*items,items.total,*region.countries,*shipping_address,*shipping_methods,*promotions,customer_id";

export interface RawCart {
  id: string;
  currency_code: string;
  email: string | null;
  region_id: string;
  customer_id: string | null;
  completed_at: string | null;
  metadata: Record<string, unknown> | null;
  item_total: number;
  discount_total: number;
  shipping_total: number;
  tax_total: number;
  total: number;
  items: {
    id: string;
    variant_id: string;
    product_id: string;
    product_handle: string;
    product_title: string;
    variant_title: string | null;
    thumbnail: string | null;
    quantity: number;
    unit_price: number;
    total: number;
    metadata: Record<string, unknown> | null;
    created_at: string;
  }[];
  region: { countries: { iso_2: string }[] } | null;
  shipping_address: Partial<Address> | null;
  shipping_methods: { shipping_option_id: string }[] | null;
  promotions: { code: string; is_automatic?: boolean }[] | null;
}

/** Key under which the backend marks a subscription line. */
export const INTERVAL_KEY = "subscription_interval_days";

/**
 * Turn a Medusa cart into what the pages show.
 *
 * @param raw The cart.
 * @param freeOver The store's free delivery thresholds, by currency.
 * @returns The cart, with its items in the order they were added.
 */
export function toCart(raw: RawCart, freeOver: Readonly<Record<string, number>>): Cart {
  const threshold = freeOver[raw.currency_code];
  const address = raw.shipping_address;
  return {
    id: raw.id,
    currency: raw.currency_code,
    countries: (raw.region?.countries ?? []).map((country) => country.iso_2),
    email: raw.email,
    address: address && {
      first_name: address.first_name ?? "",
      last_name: address.last_name ?? "",
      address_1: address.address_1 ?? "",
      address_2: address.address_2 ?? "",
      postal_code: address.postal_code ?? "",
      city: address.city ?? "",
      country_code: address.country_code ?? "",
      phone: address.phone ?? "",
    },
    items: [...raw.items]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((item) => ({
        id: item.id,
        variant_id: item.variant_id,
        product_id: item.product_id,
        product_handle: item.product_handle,
        title: item.product_title,
        variant_title: item.variant_title ?? "",
        image: item.thumbnail,
        quantity: item.quantity,
        unit_price: item.unit_price,
        total: item.total,
        interval_days: Number(item.metadata?.[INTERVAL_KEY]) || null,
      })),
    code: raw.promotions?.find((promotion) => !promotion.is_automatic)?.code ?? null,
    item_total: raw.item_total,
    discount_total: raw.discount_total,
    shipping_total: raw.shipping_total,
    tax_total: raw.tax_total,
    total: raw.total,
    shipping_option_id: raw.shipping_methods?.[0]?.shipping_option_id ?? null,
    free_shipping_missing:
      threshold === undefined
        ? null
        : Math.max(0, Math.round((threshold - raw.item_total) * 100) / 100),
  };
}
