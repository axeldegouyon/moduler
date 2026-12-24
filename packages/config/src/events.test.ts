import { describe, expect, it } from "vitest";
import {
  BROWSER_EVENTS,
  EVENT_NAMES,
  InvalidEventError,
  isEventName,
  parseEventProperties,
} from "./events.js";

describe("parseEventProperties", () => {
  it("accepts the listed properties", () => {
    const properties = { product_id: "prod_1", value: 12.5, currency: "eur" };
    expect(parseEventProperties("product.viewed", properties)).toEqual(properties);
  });

  it("rejects a property outside the allow-list", () => {
    expect(() =>
      parseEventProperties("product.viewed", { product_id: "prod_1", email: "a@example.com" }),
    ).toThrow(InvalidEventError);
  });

  it("rejects personal data hidden in an identifier", () => {
    expect(() => parseEventProperties("product.viewed", { product_id: "a@example.com" })).toThrow(
      InvalidEventError,
    );
  });

  it("never repeats the rejected value in the error", () => {
    let message = "";
    try {
      parseEventProperties("product.viewed", { product_id: "a@example.com" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("product_id");
    expect(message).not.toContain("example.com");
  });

  it.each(["unknown.event", "toString", "__proto__"])("rejects the unknown event %s", (name) => {
    expect(isEventName(name)).toBe(false);
    expect(() => parseEventProperties(name as never, {})).toThrow(InvalidEventError);
  });
});

describe("browser events", () => {
  it("leaves order and customer events to the server", () => {
    expect(BROWSER_EVENTS.every((name) => EVENT_NAMES.includes(name))).toBe(true);
    expect(BROWSER_EVENTS.some((name) => /^(order|subscription|contact)\./.test(name))).toBe(false);
  });
});
