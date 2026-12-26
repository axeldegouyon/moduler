import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountPage } from "../account/account.js";
import { SignInPage } from "../account/sign-in.js";
import { SubscriptionLinkPage } from "../subscriptions/subscriptions.js";
import { AffiliatePortal } from "../affiliates/affiliates.js";
import { ContactForm, EmailCapture, PrivacyRequestPage } from "../components/forms.js";
import { account, fakeStoreApi, IMAGE, Store } from "../testing/fixtures.js";
import { OrderStatusPage } from "./order-status.js";
import { ReviewFormPage } from "../reviews/review-form.js";
import { WithdrawalPage } from "./withdrawal.js";

const handleNextAction = vi.hoisted(() => vi.fn());
vi.mock("@stripe/stripe-js/pure", () => ({ loadStripe: async () => ({ handleNextAction }) }));

async function open(page: ReactElement, answers = {}, token?: string) {
  if (token) window.history.replaceState(null, "", `/en/page#token=${token}`);
  const api = fakeStoreApi(answers);
  vi.stubGlobal("fetch", api.fetch);
  await act(async () => render(<Store>{page}</Store>));
  return api;
}
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text);

const STATUS = {
  order_number: 12,
  placed_at: "2026-01-05",
  first_name: "Ana",
  city: "Lyon",
  stage: "SHIPPED",
  steps: [
    { stage: "RECEIVED", reached_at: "2026-01-05T10:00:00Z" },
    { stage: "PREPARING", reached_at: "2026-01-06T10:00:00Z" },
    { stage: "SHIPPED", reached_at: "2026-01-07T10:00:00Z" },
    { stage: "DELIVERED", reached_at: null },
  ],
  estimated_from: "2026-01-10",
  estimated_to: "2026-01-14",
  planned_delivery_at: null,
  trackings: [{ carrier: "Post", number: "T1", url: "https://post.test/T1" }],
  items: [{ id: "l1", title: "Wooden lamp", quantity: 2, product_id: "prod_1" }],
  withdrawal: { open: true, token: "w" },
};

describe("OrderStatusPage", () => {
  it("shows the timeline of an email link", async () => {
    const { calls } = await open(
      <OrderStatusPage />,
      { "POST order-status": { order: STATUS } },
      "abc",
    );
    expect(calls.find((call) => call.route === "POST order-status")!.body).toEqual({
      token: "abc",
    });
    expect(document.querySelector('[aria-current="step"]')!.textContent).toBe("ShippedJanuary 7");
    expect(screen.getByText("Delivered between January 10 and January 14")).toBeDefined();
    expect(screen.getByRole("link", { name: "Track with Post: T1" })).toBeDefined();
    expect(
      screen.getByRole("link", { name: "Withdraw from contract here" }).getAttribute("href"),
    ).toBe("/en/withdrawal#token=w");
  });

  it("finds an order by its number and email, and says the same whatever is wrong", async () => {
    const { calls } = await open(<OrderStatusPage />, { "POST order-status": 404 });
    await type("Order number", "#12");
    await type("Email", "ana@example.test");
    await click("Find my order");
    expect(calls.at(-1)!.body).toEqual({ order_number: "12", email: "ana@example.test" });
    expect(screen.getByRole("alert").textContent).toMatch("No order matches");
  });
});

describe("WithdrawalPage", () => {
  const form = {
    order_number: 12,
    open: true,
    token: "signed",
    items: [
      { id: "l1", title: "Wooden lamp", quantity: 2 },
      { id: "l2", title: "Bulb", quantity: 1 },
    ],
  };
  const answers = {
    "POST withdrawals/lookup": { withdrawal: form },
    "POST withdrawals": { submitted_at: "2026-01-08T14:30:00Z" },
  };

  it("takes two steps, the second with one button and nothing else", async () => {
    const { calls } = await open(<WithdrawalPage contactPath="/contact" />, answers, "abc");
    await type("Name", "Ana Martin");
    await type("Email for the confirmation", "ana@example.test");
    await userEvent.selectOptions(screen.getByLabelText("Bulb"), "0");
    await click("Continue");
    expect(calls.map((call) => call.route)).not.toContain("POST withdrawals");
    expect(document.querySelector(".mk-withdrawal")!.textContent).toBe("Confirm withdrawal");
    await click("Confirm withdrawal");
    expect(calls.at(-1)!.body).toEqual({
      token: "signed",
      name: "Ana Martin",
      email: "ana@example.test",
      items: [{ id: "l1", quantity: 2 }],
    });
    expect(screen.getByRole("status").textContent).toMatch(
      /received your withdrawal on January 8, 2026/,
    );
  });

  it("explains that the period has ended", async () => {
    const closed = { "POST withdrawals/lookup": { withdrawal: { ...form, open: false } } };
    await open(<WithdrawalPage contactPath="/contact" />, closed, "abc");
    expect(screen.getByText(/has ended/)).toBeDefined();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/en/contact");
  });
});

describe("ReviewFormPage", () => {
  const answers = { "POST reviews/lookup": { lines: [{ id: "l1", title: "Wooden lamp" }] } };

  it("sends a rating and a text with the consent to publish them", async () => {
    const { calls } = await open(<ReviewFormPage />, answers, "abc");
    await userEvent.click(screen.getByRole("radio", { name: "4 out of 5" }));
    await type("Your review", "Good light");
    await type("Name shown with your review", "Ana");
    await userEvent.click(screen.getByRole("checkbox"));
    await click("Send my review");
    await screen.findByText(/Thank you/);
    expect(calls.at(-1)!.body).toMatchObject({
      token: "abc",
      locale: "en",
      reviews: [
        {
          line_id: "l1",
          rating: 4,
          body: "Good light",
          display_name: "Ana",
          publish_consent: true,
          photos: [],
        },
      ],
    });
  });

  it("explains a link that does not work", async () => {
    await open(<ReviewFormPage />);
    expect(screen.getByRole("alert").textContent).toMatch("expired or has already been used");
  });
});

describe("SignInPage", () => {
  it("sends a link, whatever the email", async () => {
    const { calls } = await open(<SignInPage nextPath="/account" />);
    await type("Email", "ana@example.test");
    await click("Email me a link");
    expect(calls.at(-1)).toMatchObject({
      route: "POST sign-in",
      body: { email: "ana@example.test", locale: "en" },
    });
    expect(screen.getByRole("status")).toBeDefined();
  });

  it("does not sign in before a click, because mail programs open links too", async () => {
    const { calls } = await open(
      <SignInPage nextPath="/account" />,
      { "POST sign-in/confirm": 401 },
      "abc",
    );
    expect(calls.map((call) => call.route)).toEqual(["GET cart"]);
    await click("Sign me in");
    expect(calls.at(-1)!.route).toBe("POST sign-in/confirm");
    expect(screen.getByRole("alert").textContent).toMatch("Ask for a new one");
  });
});

describe("AccountPage", () => {
  it("shows orders, addresses, cards and subscriptions", async () => {
    await open(<AccountPage />, { "GET account": { account } });
    expect(screen.getByText("Order 12, January 5, 2026")).toBeDefined();
    expect(
      screen.getByText("visa ending in 4242, expires 04/30", { selector: "li" }),
    ).toBeDefined();
    expect(screen.getByText("Next payment on February 5, 2026: €22.90")).toBeDefined();
    expect(screen.getByText("Default delivery address")).toBeDefined();
  });

  it("cancels a subscription online, after a second click", async () => {
    const { calls } = await open(<AccountPage />, { "GET account": { account } });
    await click("Cancel my subscription");
    expect(calls.map((call) => call.route)).not.toContain("POST subscriptions/subs_1/cancel");
    await click("Yes, cancel it");
    expect(calls.map((call) => call.route)).toContain("POST subscriptions/subs_1/cancel");
  });
});

describe("a subscription the store no longer offers", () => {
  const show = (over: object) => {
    const [subscription] = account.subscriptions;
    const ending = { ...subscription, is_last_delivery: true, ...over };
    return open(<AccountPage />, {
      "GET account": { account: { ...account, subscriptions: [ending] } },
    });
  };
  const intervals = () =>
    [...screen.getByLabelText<HTMLSelectElement>("Every").options].map(({ value }) => value);

  it("says that the next delivery is the last one, and how to keep it", async () => {
    await show({ intervals_days: [60, 90] });
    expect(screen.getByText(/This is the last delivery/).textContent).toMatch(
      "Choose another interval to keep it.",
    );
    expect(intervals()).toEqual(["30", "60", "90"]);
  });

  it("proposes no other interval when the product has none", async () => {
    await show({ intervals_days: [] });
    expect(screen.getByText(/This is the last delivery/).textContent).not.toMatch("Choose");
    expect(intervals()).toEqual(["30"]);
  });
});

describe("one-click purchase", () => {
  const summary = {
    cart: {
      id: "cart_9",
      currency_code: "eur",
      item_total: 40,
      discount_total: 0,
      shipping_total: 4.9,
      tax_total: 7,
      total: 44.9,
      items: [{ title: "Wooden lamp", variant_title: "Small", quantity: 2, total: 40 }],
      shipping_method: "Standard",
      address: {
        name: "Ana",
        address_1: "2 Rue Haute",
        postal_code: "69001",
        city: "Lyon",
        country: "fr",
      },
    },
    cards: account.cards,
  };
  const order = {
    id: "order_1",
    order_number: 13,
    total: 44.9,
    currency_code: "eur",
    items: [],
    event_id: null,
    status_url: "http://localhost:3000/en/order-status#token=t",
  };
  const answers = {
    "GET account": { account },
    "GET cart": { cart: null, signed_in: true },
    "POST one-click": summary,
  };
  beforeEach(() => handleNextAction.mockReset().mockResolvedValue({}));

  it("shows a summary, then asks the bank when it wants to", async () => {
    let attempts = 0;
    const pay = () =>
      ++attempts === 1
        ? { status: "CONFIRMATION_REQUIRED", client_secret: "cs" }
        : { status: "PAID", order };
    const { calls } = await open(<AccountPage />, { ...answers, "POST one-click/cart_9/pay": pay });
    await click("Buy now in one click");
    expect(attempts).toBe(0);
    expect(screen.getByRole("dialog").textContent).toContain("€44.90");
    await click("Order and pay");
    await waitFor(() => expect(attempts).toBe(2));
    expect(handleNextAction).toHaveBeenCalledWith({ clientSecret: "cs" });
    expect(calls.at(-1)!.body).toEqual({ card_id: "pm_1" });
  });

  it("offers the normal checkout when the card is refused", async () => {
    handleNextAction.mockResolvedValue({ error: { message: "refused" } });
    const pay = { status: "CONFIRMATION_REQUIRED", client_secret: "cs" };
    await open(<AccountPage />, { ...answers, "POST one-click/cart_9/pay": pay });
    await click("Buy now in one click");
    await click("Order and pay");
    expect((await screen.findByRole("alert")).textContent).toMatch("nothing was charged");
    expect(screen.getByRole("link", { name: "Continue with the normal checkout" })).toBeDefined();
  });
});

describe("SubscriptionLinkPage", () => {
  it("skips from an email without signing in", async () => {
    const [subscription] = account.subscriptions;
    const { calls } = await open(
      <SubscriptionLinkPage />,
      { "POST subscriptions/link": { subscription } },
      "abc",
    );
    await click("Skip the next delivery");
    expect(calls.at(-1)!.body).toEqual({ token: "abc", action: "skip" });
    expect(screen.getByRole("status").textContent).toBe("Your subscription is up to date.");
  });
});

describe("AffiliatePortal", () => {
  const me = {
    name: "Anna",
    status: "ACTIVE",
    commission_rate: 0.125,
    link: "https://example.test/r/anna",
    codes: ["ANNA"],
    payout_method: { available: ["PAYPAL", "STRIPE"], provider: null, ready: false, account: null },
    totals: [{ currency_code: "eur", status: "PENDING", amount: 12 }],
    commissions: [],
    payouts: [],
  };

  it("shows what was earned, and asks to sign in again before changing the account", async () => {
    await open(<AffiliatePortal />, {
      "GET affiliate": me,
      "POST affiliate/payout-method": 403,
    });
    expect(screen.getByText("Your commission: 12.5%")).toBeDefined();
    expect(screen.getByText(/€12.00/)).toBeDefined();
    await type("Your PayPal email", "anna@example.test");
    await click("Pay me with PayPal");
    expect((await screen.findByRole("alert")).textContent).toMatch("sign in again");
  });
});

describe("forms", () => {
  it("sends one contact message, with an id that makes a retry safe", async () => {
    let attempts = 0;
    const { calls } = await open(<ContactForm />, {
      "POST contact-messages": () => (++attempts === 1 ? 500 : undefined),
    });
    await type("Name", "Ana");
    await type("Email", "ana@example.test");
    await type("Message", "Hello");
    await click("Send my message");
    await click("Send my message");
    const sent = calls.filter((call) => call.route === "POST contact-messages");
    expect(sent).toHaveLength(2);
    expect(sent[0]!.body.request_id).toBe(sent[1]!.body.request_id);
    expect(screen.getByText(/Your message has been sent/)).toBeDefined();
  });

  it("asks for an email once a month, never on the checkout", async () => {
    const page = <EmailCapture benefit="10 % off" source="home" />;
    const { calls } = await open(page);
    await type("Your email", "ana@example.test");
    await userEvent.click(screen.getByRole("checkbox"));
    await click("Send");
    expect(calls.at(-1)!.body).toMatchObject({ source: "home", opt_in: true, policy_version: "1" });
    await open(<main>{page}</main>);
    expect(screen.queryByLabelText("Your email")).toBeNull();
  });

  it("is absent from the checkout", async () => {
    window.history.replaceState(null, "", "/en/checkout");
    await open(<EmailCapture benefit="10 % off" source="home" />);
    expect(screen.queryByLabelText("Your email")).toBeNull();
  });

  it("deletes personal data only after a click", async () => {
    const { calls } = await open(
      <PrivacyRequestPage />,
      { "POST privacy-requests/confirm": { kind: "ERASE", data: null } },
      "abc",
    );
    expect(calls).toHaveLength(1);
    await click("Confirm my request");
    expect(screen.getByRole("status").textContent).toMatch("Your data has been deleted");
  });
});

it("needs no network for its pictures", () => expect(IMAGE).toMatch(/^data:/));
