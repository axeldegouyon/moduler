import { EMAIL_TEMPLATES, type StoreConfig, type TransactionalMessage } from "@modulerjs/config";
import type { CustomEmailCopies } from "@modulerjs/languages/emails";
import { describe, expect, it, vi } from "vitest";
import { smtp } from "./index.js";
import { type MailTransport, SmtpMailer } from "./server.js";

const config = {
  identity: { name: "Sample & Co", supportEmail: "help@example.com" },
  email: { fromAddress: "store@example.com" },
} as unknown as StoreConfig;

/** Send an email, and return what the SMTP server receives. */
async function send(message: Partial<TransactionalMessage>, copies?: CustomEmailCopies) {
  const sendMail = vi.fn<MailTransport["sendMail"]>(async () => {});
  await new SmtpMailer({ config, env: {} }, copies, { sendMail }).send({
    messageId: "1",
    template: "order_shipped",
    to: "shopper@example.com",
    locale: "en",
    data: {},
    ...message,
  });
  return sendMail.mock.calls[0]![0];
}

const shipped = {
  order_number: 1001,
  first_name: "Sample",
  items: [{ title: "Mug", quantity: 2 }],
  trackings: [{ carrier: "Post", number: "T-1", url: "https://post.example.com/T-1" }],
  status_url: "https://example.com/en/order-status#token=a",
  withdrawal_url: "https://example.com/en/withdrawal#token=b",
};

describe("SmtpMailer", () => {
  it.each(
    EMAIL_TEMPLATES.flatMap(
      (template) =>
        [
          [template, "en"],
          [template, "fr"],
        ] as const,
    ),
  )("writes %s in %s without leaving a placeholder", async (template, locale) => {
    const { subject, html, text } = await send({ template, locale });
    for (const part of [html, text]) expect(part).not.toMatch(/\{\w|undefined|null|Invalid/);
    expect(subject).not.toContain("{");
  });

  it("shows the parcel, the items, the order and the right to withdraw", async () => {
    const mail = await send({ data: shipped });
    expect(mail).toMatchObject({
      from: { name: "Sample & Co", address: "store@example.com" },
      replyTo: "help@example.com",
      messageId: "<1@example.com>",
      subject: "Your order 1001 is on its way",
    });
    expect(mail.text).toContain("Hello Sample,");
    expect(mail.text).toContain("Post: T-1: https://post.example.com/T-1");
    expect(mail.text).toContain("2 × Mug");
    expect(mail.text).toContain(`Withdraw from contract here: ${shipped.withdrawal_url}`);
    expect(mail.html).toContain(`href="${shipped.status_url}"`);
    expect(mail.html).toContain("Sample &amp; Co");
  });

  it("attaches the invoice, and nothing when there is none", async () => {
    const attachments = [
      { filename: "2026-000001.pdf", contentType: "application/pdf", content: "JVBERi0=" },
    ];
    expect((await send({ data: shipped, attachments })).attachments).toEqual([
      { ...attachments[0], content: Buffer.from("%PDF-") },
    ]);
    expect(await send({ data: shipped })).not.toHaveProperty("attachments");
  });

  it("leaves out a line whose value is missing", async () => {
    expect((await send({ data: { ...shipped, first_name: null } })).text).not.toContain("Hello");
  });

  it("escapes what a visitor typed, and answers to them", async () => {
    const mail = await send({
      template: "contact_message",
      data: {
        name: "A\r\nBcc: x@example.com",
        reply_to: "visitor@example.com",
        message: "<img src=x onerror=alert(1)>\nBye",
      },
    });
    expect(mail.html).toContain("&lt;img src=x onerror=alert(1)&gt;<br>Bye");
    expect(mail.html).not.toContain("<img");
    expect(mail.subject).toBe("Message from A Bcc: x@example.com");
    expect(mail.replyTo).toBe("visitor@example.com");
  });

  it("never links to anything but a web address", async () => {
    const trackings = [{ carrier: "Post", number: "T-1", url: "javascript:alert(1)" }];
    expect((await send({ data: { ...shipped, trackings } })).html).not.toContain("javascript:");
  });

  it("writes dates in the customer's language, and uses the store's own words", async () => {
    const data = { withdrawn_at: "2026-01-05T10:00:00Z", withdrawn_by: "Sample", order_number: 7 };
    const french = await send({ template: "withdrawal_acknowledged", locale: "fr-BE", data });
    expect(french.text).toContain("5 janvier 2026");
    const own = { en: { order_shipped: { subject: "Gone!", text: ["Order {order_number}"] } } };
    const mail = await send({ data: shipped }, own);
    expect(mail.subject).toBe("Gone!");
    expect(mail.text).toContain("Order 1001");
  });
});

describe("smtp", () => {
  it("needs a password only when the server has a user", () => {
    const secretsFor = (settings: object) =>
      smtp.secrets!(smtp.settings.parse({ host: "smtp.example.com", ...settings }));
    expect(secretsFor({})).toEqual([]);
    expect(secretsFor({ user: "store" })).toEqual(["SMTP_PASSWORD"]);
  });
});
