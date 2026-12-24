import { account, cart, product, reviews } from "./fixtures.js";

const DATES = { currency_code: "eur", from: "2026-01-10", to: "2026-01-14" };
const ORDER = {
  id: "order_1",
  order_number: 12,
  total: 44.9,
  currency_code: "eur",
  product_ids: [product.id],
  event_id: null,
  status_url: "http://localhost:3000/en/order-status",
};

/** What the store's API answers in Storybook. */
export const ANSWERS: Record<string, unknown> = {
  "GET cart": { cart, signed_in: true },
  "POST cart/items": { cart },
  "POST cart/items/item_1": { cart },
  "POST cart/code": { cart, reason: "UNKNOWN" },
  "GET delivery-estimate": {
    methods: [{ code: "STANDARD", name: "Standard", price: 4.9, ...DATES }],
  },
  "POST checkout/details": {
    cart: { ...cart, email: account.email, address: account.addresses[0] },
  },
  "GET checkout/shipping": {
    options: [
      { id: "so_std", name: "Standard", price: 4.9, ...DATES },
      { id: "so_exp", name: "Express", price: 12, ...DATES },
    ],
  },
  "POST checkout/shipping": {
    cart: {
      ...cart,
      email: account.email,
      address: account.addresses[0],
      shipping_option_id: "so_std",
      shipping_total: 4.9,
      total: 44.9,
    },
  },
  "GET checkout/order": { order: ORDER },
  "GET account": { account },
  [`GET products/${product.id}/reviews`]: reviews,
  "GET affiliates/anna": { affiliate: { name: "Anna", code: "ANNA" } },
  "GET affiliate": {
    name: "Anna",
    status: "ACTIVE",
    commission_rate: 0.1,
    link: "https://example.test/r/anna",
    codes: ["ANNA"],
    payout_method: { available: ["PAYPAL", "STRIPE"], provider: null, ready: false, account: null },
    totals: [{ currency_code: "eur", status: "PENDING", amount: 12 }],
    commissions: [],
    payouts: [],
  },
  "POST order-status": {
    order: {
      order_number: 12,
      placed_at: "2026-01-05",
      first_name: "Ana",
      city: "Lyon",
      stage: "SHIPPED",
      steps: [
        { stage: "RECEIVED", reached_at: "2026-01-05" },
        { stage: "PREPARING", reached_at: "2026-01-06" },
        { stage: "SHIPPED", reached_at: "2026-01-07" },
        { stage: "DELIVERED", reached_at: null },
      ],
      estimated_from: DATES.from,
      estimated_to: DATES.to,
      planned_delivery_at: null,
      trackings: [{ carrier: "Post", number: "T1", url: "https://example.test/T1" }],
      items: [{ id: "line_1", title: product.title, quantity: 2, product_id: product.id }],
      withdrawal: { open: true, token: "example" },
    },
  },
};
