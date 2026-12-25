import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cart, fakeStoreApi, Store } from "../testing/fixtures.js";
import { CartDrawer, CartPage, CodeForm } from "../components/cart.js";
import { useCart } from "../client/store.js";
import { Checkout, CheckoutReturn, OrderConfirmation } from "./checkout.js";
import { renderersOf } from "./payment.js";
import { startTrackers } from "../tracking/track.js";
import { toMinorUnits } from "./stripe.js";

const ADDRESS = {
  first_name: "Ana",
  last_name: "Martin",
  address_1: "2 Rue Haute",
  address_2: "",
  postal_code: "69001",
  city: "Lyon",
  country_code: "fr",
  phone: "0600000000",
};
const DETAILED = { ...cart, email: "ana@example.test", address: ADDRESS };
const SHIPPED = { ...DETAILED, shipping_option_id: "so_std", shipping_total: 4.9, total: 44.9 };
const ORDER = {
  id: "order_1",
  order_number: 12,
  total: 44.9,
  currency_code: "eur",
  items: [{ product_id: "prod_1", quantity: 2 }],
  event_id: "event_1",
  status_url: "http://localhost:3000/en/order-status#token=t",
};
const option = { currency_code: "eur", from: "2026-01-10", to: "2026-01-14" };
const ANSWERS = {
  "GET cart": { cart, signed_in: false },
  "POST checkout/details": { cart: DETAILED },
  "GET checkout/shipping": {
    options: [
      { id: "so_exp", name: "Express", price: 12, ...option },
      { id: "so_std", name: "Standard", price: 4.9, ...option },
    ],
  },
  "POST checkout/shipping": { cart: SHIPPED },
  "POST checkout/payment": {
    session: { provider_id: "pp_system_default", amount: 44.9, currency: "eur", data: {} },
  },
  "POST checkout/complete": { order: ORDER, first: true },
};

async function open(
  answers = {},
  page = <Checkout paymentMethods={["Visa"]} termsPath="/terms" />,
) {
  const api = fakeStoreApi({ ...ANSWERS, ...answers });
  vi.stubGlobal("fetch", api.fetch);
  await act(async () => render(<Store>{page}</Store>));
  return api;
}

/** Fill the first step and go on to the payment. */
async function fillDetails() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Email"), "ana@example.test");
  await user.type(screen.getByLabelText("First name"), ADDRESS.first_name);
  await user.type(screen.getByLabelText("Last name"), ADDRESS.last_name);
  await user.type(screen.getByLabelText("Address"), ADDRESS.address_1);
  await user.type(screen.getByLabelText("Postal code"), ADDRESS.postal_code);
  await user.type(screen.getByLabelText("City"), ADDRESS.city);
  await user.type(screen.getByLabelText("Phone, for the carrier"), ADDRESS.phone);
  await user.click(screen.getByRole("button", { name: "Continue" }));
}

const tracked = vi.fn();
// The trackers live as long as the page, so every test shares this one.
startTrackers([{ purposes: [], track: tracked }]);
beforeEach(() => {
  tracked.mockClear();
  vi.mocked(useRouter().replace).mockClear();
});

describe("Checkout", () => {
  it("lets a guest order, from the address to the thank-you page", async () => {
    const { calls } = await open();
    expect(screen.getByText("We accept Visa")).toBeDefined();
    await fillDetails();
    const details = calls.find((call) => call.route === "POST checkout/details")!;
    expect(details.body).toEqual({ email: "ana@example.test", address: ADDRESS });
    // The cheapest method is chosen, whatever the order of the list.
    expect(calls.find((call) => call.route === "POST checkout/shipping")!.body).toEqual({
      option_id: "so_std",
    });
    await userEvent.click(await screen.findByRole("button", { name: "Place a test order" }));
    await waitFor(() => expect(useRouter().replace).toHaveBeenCalledWith("/en/order-confirmed"));
    expect(tracked.mock.calls.flat()).toMatchObject([
      { name: "checkout.started", properties: { value: 40, currency: "eur" } },
      {
        name: "order.placed",
        eventId: "event_1",
        properties: {
          value: 44.9,
          currency: "eur",
          items: [{ product_id: "prod_1", quantity: 2 }],
        },
      },
    ]);
  });

  it("does not subscribe anyone to emails who did not ask", async () => {
    const { calls } = await open();
    expect(
      screen.getByRole<HTMLInputElement>("checkbox", { name: /offers and news/ }).checked,
    ).toBe(false);
    await fillDetails();
    expect(calls.map((call) => call.route)).not.toContain("POST contacts");
  });

  it("records the offer to receive emails when it is ticked", async () => {
    const { calls } = await open();
    await userEvent.click(screen.getByRole("checkbox", { name: /offers and news/ }));
    await fillDetails();
    expect(calls.find((call) => call.route === "POST contacts")!.body).toMatchObject({
      email: "ana@example.test",
      opt_in: true,
      policy_version: "1",
    });
  });

  it("counts a purchase once when the page is loaded again", async () => {
    await open({ "POST checkout/complete": { order: ORDER, first: false } }, <CheckoutReturn />);
    await waitFor(() => expect(useRouter().replace).toHaveBeenCalled());
    expect(tracked).not.toHaveBeenCalled();
  });

  it("offers to pay again when the bank refused", async () => {
    await open({ "POST checkout/complete": { order: null, first: false } }, <CheckoutReturn />);
    expect((await screen.findByRole("alert")).textContent).toMatch("nothing was charged");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/en/checkout");
  });

  it("waits while the store is already placing the order", async () => {
    let attempt = 0;
    const complete = () => (++attempt === 1 ? 409 : { order: ORDER, first: true });
    await open({ "POST checkout/complete": complete }, <CheckoutReturn />);
    await waitFor(() => expect(useRouter().replace).toHaveBeenCalled(), { timeout: 2000 });
    expect(attempt).toBe(2);
  });

  it("says that nothing can be delivered there", async () => {
    await open({ "GET checkout/shipping": { options: [] } });
    await fillDetails();
    expect(
      await screen.findByText("No delivery method is available for this address."),
    ).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Payment" })).toBeNull();
  });

  it("keeps an empty cart out", async () => {
    await open({ "GET cart": { cart: null, signed_in: false } });
    expect(screen.getByText("Your cart is empty.")).toBeDefined();
  });
});

describe("a subscription", () => {
  const items = [{ ...cart.items[0]!, quantity: 1, unit_price: 18, interval_days: 30 }];
  const answers = {
    "GET cart": { cart: { ...cart, items }, signed_in: true },
    "POST checkout/details": { cart: { ...DETAILED, items } },
    "POST checkout/shipping": { cart: { ...SHIPPED, items } },
  };

  it("needs an explicit agreement, whose text is sent as shown", async () => {
    const Renderer = ({ start }: { start: () => Promise<unknown> }) => (
      <button onClick={() => void start()}>Pay</button>
    );
    const api = fakeStoreApi({ ...ANSWERS, ...answers });
    vi.stubGlobal("fetch", api.fetch);
    await act(async () =>
      render(
        // Only cards can be charged again, so the test takes the place of Stripe.
        <Store
          paymentRenderers={{ stripe: Renderer }}
          overrides={{
            regions: [
              {
                id: "eu",
                name: "Europe",
                currency: "eur",
                countries: ["fr"],
                vatRates: { fr: 20 },
                defaultLocale: "en",
                paymentProviders: ["stripe", "system"],
              },
            ],
          }}
        >
          <Checkout paymentMethods={["Visa"]} termsPath="/terms" />
        </Store>,
      ),
    );
    await fillDetails();
    const pay = await screen.findByRole("button", { name: "Pay" });
    expect(screen.queryByRole("button", { name: "Place a test order" })).toBeNull();
    await userEvent.click(pay);
    expect(screen.getByRole("alert").textContent).toMatch("Agree to the automatic payments");
    expect(api.calls.map((call) => call.route)).not.toContain("POST checkout/payment");

    const agreement = screen.getByRole("checkbox", { name: /€22.90 every 30 days/ });
    await userEvent.click(agreement);
    await userEvent.click(pay);
    const sent = api.calls.find((call) => call.route === "POST checkout/agreement")!;
    expect(sent.body.mandate_text).toMatch(/^I authorise Example to charge this card €22.90/);
    expect(api.calls.at(-1)!.route).toBe("POST checkout/payment");
  });

  it("can only be paid by card", () => {
    expect(
      renderersOf(["wallet", "stripe"], { wallet: () => null }, true).map((r) => r.provider),
    ).toEqual(["stripe"]);
    expect(
      renderersOf(["wallet", "stripe", "unknown"], { wallet: () => null }, false),
    ).toHaveLength(2);
  });
});

describe("OrderConfirmation", () => {
  it("thanks the customer and links to the order", async () => {
    await open({ "GET checkout/order": { order: ORDER } }, <OrderConfirmation />);
    expect(screen.getByText("Your order number is 12.")).toBeDefined();
    expect(screen.getByRole("link").getAttribute("href")).toBe(ORDER.status_url);
  });

  it("says so when there is no order", async () => {
    await open({ "GET checkout/order": { order: null } }, <OrderConfirmation />);
    expect(screen.getByText("There is no recent order on this device.")).toBeDefined();
  });
});

describe("the cart", () => {
  const OpenCart = () => {
    const { setOpen } = useCart();
    return <button onClick={() => setOpen(true)}>Open</button>;
  };

  it("changes quantities and shows what is missing for free delivery", async () => {
    const { calls } = await open(
      { "POST cart/items/item_1": { cart: { ...cart, items: [] } } },
      <>
        <OpenCart />
        <CartDrawer />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByText("€10.00 more for free delivery")).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "Add one Wooden lamp" }));
    expect(calls.at(-1)).toMatchObject({ route: "POST cart/items/item_1", body: { quantity: 3 } });
    expect(screen.getByText("Your cart is empty.")).toBeDefined();
  });

  it("says why a code is refused", async () => {
    await open({ "POST cart/code": { cart, reason: "EXPIRED" } }, <CodeForm cart={cart} />);
    await userEvent.type(screen.getByRole("textbox"), "SPRING");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByRole("alert").textContent).toBe("This code has expired.");
  });

  it("opens the cart of a reminder and removes its token from the address", async () => {
    window.history.replaceState(null, "", "/en/cart#token=abc");
    const { calls } = await open({ "POST cart/resume": { cart } }, <CartPage />);
    expect(screen.getByText("We have brought your cart back.")).toBeDefined();
    expect(calls.find((call) => call.route === "POST cart/resume")!.body).toEqual({ token: "abc" });
    expect(window.location.hash).toBe("");
  });
});

describe("toMinorUnits", () => {
  it("follows the currency", () => {
    expect(toMinorUnits(19.99, "eur")).toBe(1999);
    expect(toMinorUnits(500, "jpy")).toBe(500);
    expect(toMinorUnits(500, "vnd")).toBe(500);
    expect(toMinorUnits(5.123, "kwd")).toBe(5130);
    expect(toMinorUnits(5.4, "isk")).toBe(500);
  });
});
