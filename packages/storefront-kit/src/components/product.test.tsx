import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { cart, fakeStoreApi, product, reviews, Store } from "../testing/fixtures.js";
import {
  AddToCart,
  DeliveryEstimate,
  ProductProvider,
  SelectedPrice,
  SubscriptionOption,
  TrustBar,
  unitPrice,
  VariantPicker,
  VolumeTiers,
} from "./buy-area.js";
import { Faq, FaqItem } from "./content.js";
import { BundleContent, SafetyInfo } from "./product-details.js";
import { Reviews } from "../reviews/reviews.js";

/** Show a buy area with a fake store API. */
async function open(answers = {}, overrides = {}, shown = product) {
  const api = fakeStoreApi({
    "GET delivery-estimate": {
      methods: [
        {
          code: "STANDARD",
          name: "Standard",
          price: 4.9,
          currency_code: "eur",
          from: "2026-01-10",
          to: "2026-01-14",
        },
      ],
    },
    "POST cart/items": { cart },
    ...answers,
  });
  vi.stubGlobal("fetch", api.fetch);
  await act(async () =>
    render(
      <Store overrides={overrides}>
        <ProductProvider product={shown}>
          <SelectedPrice />
          <VariantPicker />
          <VolumeTiers />
          <SubscriptionOption />
          <TrustBar paymentMethods={["Visa", "PayPal"]} />
          <DeliveryEstimate />
          <AddToCart />
        </ProductProvider>
      </Store>,
    ),
  );
  return api;
}

describe("unitPrice", () => {
  const [small] = product.variants;
  it("uses the best of the sale and the tier, then the subscriber's discount", () => {
    expect(unitPrice(small!, 2)!.amount).toBe(20);
    expect(unitPrice(small!, 3)!.amount).toBe(17);
    expect(unitPrice(small!, 4, { discountPercent: 10 })!.amount).toBe(15.3);
    expect(unitPrice({ ...small!, tiers: [{ from: 2, amount: 21 }] }, 2)!.amount).toBe(20);
    expect(unitPrice({ ...small!, price: null }, 1)).toBeNull();
  });
});

describe("the buy area", () => {
  it("shows the old price, the saving and the lowest price of 30 days", async () => {
    await open();
    expect(screen.getByText("€20.00")).toBeDefined();
    expect(screen.getByText("€25.00").tagName).toBe("S");
    expect(screen.getByText("Save 20%")).toBeDefined();
    expect(screen.getByText("Lowest price of the last 30 days: €19.00")).toBeDefined();
  });

  it("says when and for how much it is delivered, and what the store promises", async () => {
    await open();
    expect(screen.getByText("Delivered between January 10 and January 14")).toBeDefined();
    expect(screen.getByText("Delivery from €4.90")).toBeDefined();
    expect(screen.getByText("Payment methods: Visa, PayPal")).toBeDefined();
    expect(screen.getByText("14 days to change your mind")).toBeDefined();
  });

  it("adds the chosen quantity", async () => {
    const { calls } = await open();
    await userEvent.click(screen.getByRole("radio", { name: /3 for €17.00/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(calls.at(-1)).toMatchObject({
      route: "POST cart/items",
      body: { variant_id: "variant_small", quantity: 3 },
    });
  });

  it("does not sell what is out of stock", async () => {
    await open();
    await userEvent.click(screen.getByRole("radio", { name: "Large" }));
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Out of stock" });
    expect(button.disabled).toBe(true);
  });

  it("never chooses the subscription in advance, and asks to sign in for one", async () => {
    await open();
    const option = screen.getByRole<HTMLInputElement>("radio", { name: /Subscribe and save/ });
    expect(option.checked).toBe(false);
    await userEvent.click(option);
    expect(screen.getByText(/€18.00, charged every 30 days/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Sign in to subscribe" })).toBeDefined();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add to cart" }).disabled).toBe(
      true,
    );
  });

  it("sends the interval of a signed-in customer", async () => {
    const { calls } = await open({ "GET cart": { cart: null, signed_in: true } });
    await userEvent.click(screen.getByRole("radio", { name: /Subscribe and save/ }));
    await userEvent.selectOptions(screen.getByRole("combobox"), "60");
    await userEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(calls.at(-1)!.body).toMatchObject({ interval_days: 60 });
  });

  it("offers the intervals of the product, and no subscription without any", async () => {
    await open({}, {}, { ...product, subscriptionIntervals: [14, 45] });
    await userEvent.click(screen.getByRole("radio", { name: /Subscribe and save/ }));
    expect(screen.getAllByRole<HTMLOptionElement>("option").map(({ value }) => value)).toEqual([
      "14",
      "45",
    ]);
    cleanup();
    await open({}, {}, { ...product, subscriptionIntervals: [] });
    expect(screen.queryByText(/Subscribe/)).toBeNull();
  });

  it("offers no subscription when the store has none", async () => {
    await open({}, { settings: { "flags.subscriptions": false } });
    expect(screen.queryByText(/Subscribe/)).toBeNull();
  });

  it("says when something went wrong", async () => {
    await open({ "POST cart/items": 500 });
    await userEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(screen.getByRole("alert").textContent).toMatch("Something went wrong");
  });

  it("measures no visitor who made no choice", async () => {
    const { calls } = await open();
    await userEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(calls.map((call) => call.route)).not.toContain("POST events");
  });
});

describe("product details", () => {
  it("shows who makes the product and its warnings", () => {
    render(
      <Store>
        <SafetyInfo safety={product.safety} />
      </Store>,
    );
    expect(screen.getByText(/Oak Works/)).toBeDefined();
    expect(screen.getByText("Keep dry")).toBeDefined();
  });

  it("explains the saving of a bundle only when every price is known", () => {
    const components = [
      { product_id: "prod_1", title: "Wooden lamp", quantity: 2 },
      { product_id: "prod_2", title: "Bulb", quantity: 1 },
    ];
    const bundle = { ...product, variants: [{ ...product.variants[0]!, components }] };
    const show = (products: (typeof product)[]) => (
      <Store>
        <BundleContent bundle={bundle} products={products} />
      </Store>
    );
    const { rerender } = render(show([product, { ...product, id: "prod_2" }]));
    expect(screen.getByText("Save €40.00 compared with buying separately")).toBeDefined();
    rerender(show([product]));
    expect(screen.queryByText(/Save/)).toBeNull();
  });

  it("marks questions up for search engines", () => {
    const { container } = render(
      <Faq title="Questions">
        <FaqItem question="Is it oak?">Yes.</FaqItem>
      </Faq>,
    );
    const question = container.querySelector<HTMLElement>('[itemtype$="/Question"]')!;
    expect(within(question).getByText("Is it oak?").getAttribute("itemprop")).toBe("name");
    expect(question.querySelector('[itemtype$="/Answer"] [itemprop="text"]')!.textContent).toBe(
      "Yes.",
    );
  });

  it("loads more reviews", async () => {
    const next = { ...reviews.reviews[0]!, id: "rev_2", title: "Solid", photos: [] };
    const { fetch, calls } = fakeStoreApi({
      "GET products/prod_1/reviews": { ...reviews, reviews: [next] },
    });
    vi.stubGlobal("fetch", fetch);
    await act(async () =>
      render(
        <Store>
          <Reviews productId="prod_1" first={reviews} />
        </Store>,
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Show more reviews" }));
    expect(calls.at(-1)!.query.get("offset")).toBe("1");
    expect(screen.getByText("Solid")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Show more reviews" })).toBeNull();
  });
});
