import type { EmailContent, EmailLayout } from "@modulerjs/config/email";
import { describe, expect, it } from "vitest";
import type { emailLayout } from "../linen/email/index.ts";

/** The emails of every folder with a theme: each one keeps the same promises. */
const DESIGNS = Object.entries(
  import.meta.glob<typeof emailLayout>("../*/email/index.ts", {
    eager: true,
    import: "emailLayout",
  }),
).map(([path, design]) => [path.split("/")[1]!, design] as const);

const email: EmailContent = {
  template: "order_shipped",
  locale: "ar",
  direction: "rtl",
  subject: "Order <1001>",
  text: [{ type: "paragraph", content: ["Hello ", { type: "strong", content: ["Anna"] }] }],
  button: { label: "Follow", url: "https://example.com/order" },
  parcels: [
    { label: "Post: T-1", url: "https://post.example.com" },
    { label: "Post: T-2", url: null },
  ],
  items: [{ title: "Mug & saucer", quantity: 2 }],
  legalLinks: [{ label: "Withdraw", url: "https://example.com/withdrawal" }],
  store: {
    name: "Sample",
    url: "https://example.com",
    company: "Sample SAS",
    address: "1 Sample Street",
  },
};

/** @returns The page that a mailbox shows. */
const open = (layout: EmailLayout, over: Partial<EmailContent> = {}) =>
  new DOMParser().parseFromString(layout({ ...email, ...over }).toString(), "text/html");

describe.each(DESIGNS)("the emails of the theme %s", (_name, design) => {
  const layout = design();

  it("show everything the email holds", () => {
    const page = open(layout);
    expect(page.title).toBe("Order <1001>");
    expect([page.documentElement.lang, page.documentElement.dir]).toEqual(["ar", "rtl"]);
    const text = page.body.textContent;
    for (const words of ["Hello Anna", "Post: T-2", "Mug & saucer", "2", "Sample SAS"]) {
      expect(text).toContain(words);
    }
    const links = [...page.querySelectorAll("a")].map((link) => link.getAttribute("href"));
    for (const url of ["order", "withdrawal"])
      expect(links).toContain(`https://example.com/${url}`);
    expect(links).toContain("https://post.example.com");
  });

  it("need no script, no stylesheet and no picture from elsewhere", () => {
    const page = open(layout);
    expect(page.querySelectorAll("script, link, iframe, img")).toHaveLength(0);
  });

  it("show nothing for what an email does not have", () => {
    const page = open(layout, { button: null, parcels: [], items: [], legalLinks: [] });
    expect(page.body.textContent).not.toMatch(/undefined|null|false/);
    expect([...page.querySelectorAll("a")].map((link) => link.textContent!.trim())).toEqual([
      "Sample",
    ]);
  });

  it("take the logo and the colours of the store", () => {
    const logo = { src: "/images/logo.png", width: 160, height: 40 };
    const page = open(design({ logo, colors: { accent: "#aa0000" } }));
    const picture = page.querySelector("img")!;
    expect(picture.src).toBe("https://example.com/images/logo.png");
    expect(picture.alt).toBe("Sample");
    expect(page.body.innerHTML).toContain("#aa0000");
  });
});
