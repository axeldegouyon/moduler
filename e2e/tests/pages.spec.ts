import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { addMugToCart, fillDetails, refuseTrackers } from "./shopper.ts";

const PAGES = [
  "/en",
  "/fr",
  "/en/categories/tableware",
  "/en/products/stoneware-mug",
  "/en/products/breakfast-set",
  "/en/bundles/breakfast-set",
  "/en/guides/choose-a-mug",
  "/en/blog",
  "/en/contact",
  "/en/privacy",
  "/en/cart",
  "/en/order-status",
  "/en/withdrawal",
  "/en/privacy-request",
  "/en/account/sign-in",
  "/en/affiliates/sign-in",
  "/en/no-such-page",
];

/** @param page A page. Check it against WCAG 2.2 AA, and that nothing is cut on its side. */
async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })),
  ).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const path of PAGES) {
  test(`${path} is accessible and raises no error`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().includes("status of 404")) {
        errors.push(message.text());
      }
    });
    await page.goto(path);
    // With the privacy banner, then without it.
    await expect(page.getByRole("button", { name: /^(Refuse|Refuser)$/ })).toBeVisible();
    await expectAccessible(page);
    await page.getByRole("button", { name: /^(Refuse|Refuser)$/ }).click();
    await expectAccessible(page);
    expect(errors).toEqual([]);
  });
}

test("the cart and every step of the checkout are accessible", async ({ page }) => {
  await addMugToCart(page);
  await expectAccessible(page);
  await page.getByRole("dialog").getByRole("link", { name: "Checkout" }).click();
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await expectAccessible(page);
  await fillDetails(page);
  await expect(page.getByRole("button", { name: "Place a test order" })).toBeVisible();
  await expectAccessible(page);
});

test("a product page shows the stock of now, or its own when that is unknown", async ({ page }) => {
  const stock = "**/api/store/products/*/stock";
  const buy = page.locator(".mk-add button").first();
  const [answer] = await Promise.all([
    page.waitForResponse(stock),
    page.goto("/en/products/stoneware-mug"),
  ]);
  expect(answer.headers()["cache-control"]).toBe("private, no-store");
  const { in_stock: inStock } = (await answer.json()) as { in_stock: Record<string, boolean> };
  expect(Object.values(inStock)).toContain(true);
  await expect(buy).toBeEnabled();

  const soldOut = Object.fromEntries(Object.keys(inStock).map((id) => [id, false]));
  await page.route(stock, (route) => route.fulfill({ json: { in_stock: soldOut } }));
  await page.reload();
  await expect(buy).toHaveText("Out of stock");
  await expect(buy).toBeDisabled();

  await page.route(stock, (route) => route.abort());
  await page.reload();
  await expect(buy).toBeEnabled();
});

test("the keyboard reaches the content first and can choose an option", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "phones have no keyboard");
  await page.goto("/en/products/stoneware-mug");
  await refuseTrackers(page);
  await page.reload();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to the content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#content")).toBeFocused();
  await page.getByRole("radio", { name: "Sand" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Slate" })).toBeChecked();
});

test("nothing is loaded from another site before a choice is made", async ({ page, baseURL }) => {
  const others: string[] = [];
  page.on("request", (request) => {
    const { origin, protocol } = new URL(request.url());
    if (protocol.startsWith("http") && origin !== new URL(baseURL!).origin) {
      others.push(request.url());
    }
  });
  await page.goto("/en/products/stoneware-mug");
  await expect(page.getByRole("button", { name: "Refuse" })).toBeVisible();
  expect(others).toEqual([]);
});

test("the catalog speaks the language of the page", async ({ page }) => {
  await page.goto("/fr/products/stoneware-mug");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tasse en grès");
  await expect(page.getByRole("group", { name: "Couleur" }).getByText("Ardoise")).toBeVisible();
  await page.getByRole("button", { name: "Refuser" }).click();
  await page.getByRole("button", { name: "Ajouter au panier" }).first().click();
  await expect(page.getByRole("dialog").getByText("Tasse en grès")).toBeVisible();
});

test("a visitor finds the language they chose again", async ({ page }) => {
  await page.goto("/en");
  await page.getByRole("link", { name: "Deutsch" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await page.goto("/");
  await expect(page).toHaveURL(/\/de$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
});

test("search engines get the pages in every language and the right rules", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/en/products/stoneware-mug");
  expect(sitemap).toContain('hreflang="fr"');
  expect(sitemap).not.toContain("/checkout");
  const page = await (await request.get("/en/products/stoneware-mug")).text();
  expect(page).toContain('rel="canonical"');
  expect(page).toContain('"@type":"Product"');
  const checkout = await (await request.get("/en/checkout")).text();
  expect(checkout).toMatch(/<meta name="robots" content="noindex/);
});

test("the browser gets the security headers and no way to the backend", async ({ request }) => {
  const answer = await request.get("/en");
  expect(answer.headers()).toMatchObject({
    "content-security-policy": expect.stringContaining("frame-ancestors 'none'"),
    "x-content-type-options": "nosniff",
  });
  expect(answer.headers()).not.toHaveProperty("x-powered-by");
  expect((await request.get("/api/store/admin/orders")).status()).toBe(404);
  expect((await request.get("/api/store/%2e%2e/admin/orders")).status()).toBe(404);
});
