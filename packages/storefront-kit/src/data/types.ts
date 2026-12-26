export interface ProductPrice {
  /** What one unit costs, VAT included. */
  amount: number;
  currency: string;
  /** The price before the sale, when there is one. */
  compareAt: number | null;
  /** The lowest price of the 30 days before the sale, which EU law asks to show. */
  lowestPrior: number | null;
}

/** What search engines show, when it is not the title and the text of the page. */
export interface Seo {
  title: string | null;
  description: string | null;
}

export interface CategoryLink {
  id: string;
  handle: string;
  name: string;
}

export interface Category extends CategoryLink {
  description: string;
  parent: CategoryLink | null;
  children: CategoryLink[];
}

/** A category with what only its own page needs. */
export interface CategoryDetails extends Category {
  seo: Seo | null;
}

/** A product in a list. */
export interface ProductSummary {
  id: string;
  handle: string;
  title: string;
  subtitle: string;
  image: string | null;
  /** The cheapest variant's price; null when nothing is priced in this region. */
  price: ProductPrice | null;
  hasSeveralPrices: boolean;
  inStock: boolean;
}

export interface Variant {
  id: string;
  sku: string | null;
  title: string;
  /** Option title to value. */
  options: Record<string, string>;
  price: ProductPrice | null;
  inStock: boolean;
  tiers: { from: number; amount: number }[];
  components: { product_id: string; title: string; quantity: number }[];
}

export interface Review {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  display_name: string;
  locale: string;
  created_at: string;
  photos: string[];
}

export interface ReviewPage {
  reviews: Review[];
  count: number;
  average: number | null;
}

export interface ProductSafety {
  manufacturer_name: string;
  manufacturer_address: string;
  responsible_person_name: string | null;
  responsible_person_address: string | null;
  identifier: string;
  warnings: string | null;
}

export interface Product extends ProductSummary {
  description: string;
  images: string[];
  categories: CategoryLink[];
  /** The options of the product, with every value a variant uses. */
  options: { title: string; values: string[] }[];
  variants: Variant[];
  attributes: Record<string, unknown>;
  /** The days between two deliveries that it offers; empty when it has no subscription. */
  subscriptionIntervals: number[];
  safety: ProductSafety | null;
  claims: string[];
  rating: { count: number; average: number | null };
  seo: Seo | null;
}

export interface Address {
  first_name: string;
  last_name: string;
  address_1: string;
  address_2?: string;
  postal_code: string;
  city: string;
  country_code: string;
  phone?: string;
}

export interface SavedAddress extends Address {
  id: string;
  is_default_shipping: boolean;
}

export interface CartItem {
  id: string;
  variant_id: string;
  product_id: string;
  product_handle: string;
  title: string;
  variant_title: string;
  image: string | null;
  quantity: number;
  unit_price: number;
  total: number;
  /** Set on a subscription. */
  interval_days: number | null;
}

export interface Cart {
  id: string;
  currency: string;
  countries: string[];
  email: string | null;
  address: Partial<Address> | null;
  items: CartItem[];
  code: string | null;
  item_total: number;
  discount_total: number;
  shipping_total: number;
  tax_total: number;
  total: number;
  shipping_option_id: string | null;
  /** What is missing for free delivery; null when the store has no threshold. */
  free_shipping_missing: number | null;
}

export interface ShippingOption {
  id: string;
  name: string;
  price: number;
  currency_code: string;
  from: string;
  to: string;
}

export interface DeliveryMethod {
  code: string;
  name: string;
  price: number;
  currency_code: string;
  from: string;
  to: string;
}

export interface PaymentSession {
  provider_id: string;
  amount: number;
  currency: string;
  /** What the provider's own script needs, for example a client secret. */
  data: Record<string, unknown>;
}

export interface PlacedOrder {
  id: string;
  order_number: number;
  total: number;
  currency_code: string;
  items: { product_id: string; quantity: number }[];
  event_id: string | null;
  status_url: string;
}

export interface OrderStatus {
  order_number: number;
  placed_at: string;
  first_name: string;
  city: string;
  stage: string | null;
  steps: { stage: "RECEIVED" | "PREPARING" | "SHIPPED" | "DELIVERED"; reached_at: string | null }[];
  estimated_from: string | null;
  estimated_to: string | null;
  planned_delivery_at: string | null;
  trackings: { carrier: string; number: string; url: string | null }[];
  items: { id: string; title: string; quantity: number; product_id: string }[];
  withdrawal: { open: boolean; token: string };
  /** The invoice and the credit notes, for someone who came from the link of an email. */
  documents?: OrderDocument[];
}

export interface OrderDocument {
  number: string;
  type: "INVOICE" | "CREDIT_NOTE";
  issued_on: string;
}

export interface WithdrawalForm {
  order_number: number;
  open: boolean;
  items: { id: string; title: string; quantity: number }[];
  token: string;
}

export interface SavedCard {
  id: string;
  brand: string;
  last4: string;
  exp_month: number;
  exp_year: number;
}

export interface Subscription {
  id: string;
  status: "ACTIVE" | "PAUSED" | "CANCELLED";
  title: string;
  variant_id: string;
  quantity: number;
  interval_days: number;
  /** The intervals the store offers for this product now. */
  intervals_days: number[];
  next_renewal_on: string | null;
  /** The store no longer offers it: it ends after the next delivery. */
  is_last_delivery: boolean;
  amount: number;
  currency_code: string;
  shipping_address_id: string;
  card_id: string;
}

export interface AccountOrder {
  id: string;
  number: number;
  created_at: string;
  is_cancelled: boolean;
  total: number;
  currency: string;
  items: { title: string; quantity: number; variant_id: string | null }[];
}

export interface Account {
  email: string;
  first_name: string | null;
  last_name: string | null;
  orders: AccountOrder[];
  addresses: SavedAddress[];
  cards: SavedCard[];
  subscriptions: Subscription[];
}

export interface OneClickSummary {
  cart: {
    id: string;
    currency_code: string;
    item_total: number;
    discount_total: number;
    shipping_total: number;
    tax_total: number;
    total: number;
    items: { title: string; variant_title: string; quantity: number; total: number }[];
    shipping_method: string;
    address: {
      name: string;
      address_1: string;
      postal_code: string;
      city: string;
      country: string;
    };
  };
  cards: SavedCard[];
}

/** A card payment that worked, or that the bank wants confirmed. */
export type CardPayment =
  | { status: "PAID"; order: PlacedOrder }
  | { status: "CONFIRMATION_REQUIRED"; client_secret: string };

export interface AffiliateAccount {
  name: string;
  status: string;
  commission_rate: number;
  link: string;
  codes: string[];
  payout_method: {
    available: ("PAYPAL" | "STRIPE")[];
    provider: "PAYPAL" | "STRIPE" | null;
    ready: boolean;
    account: string | null;
  };
  totals: { currency_code: string; status: string; amount: number }[];
  commissions: { date: string; amount: number; currency_code: string; status: string }[];
  payouts: {
    date: string;
    amount: number;
    currency_code: string;
    status: string;
    paid_at: string | null;
  }[];
}
