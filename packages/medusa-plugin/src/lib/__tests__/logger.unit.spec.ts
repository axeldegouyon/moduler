import { JsonLogger, scrub, scrubText } from "../logger";

describe("scrubText", () => {
  it.each([
    ["Mail to jane.doe+shop@example.co.uk failed", "Mail to [email] failed"],
    ["Call +33 6 12 34 56 78 now", "Call [phone] now"],
    ["key sk_test_abcdefgh1234", "key [secret]"],
    ["postgres://user:pass@db:5432/store", "postgres://[redacted]@db:5432/store"],
    ["Authorization: Bearer abc.def", "Authorization: [secret]"],
  ])("cleans %s", (input, expected) => expect(scrubText(input)).toBe(expected));

  it.each(["order 1001 failed", "at 2026-01-05T10:00:00.000Z", "order_01JABCDEF", "HTTP 503"])(
    "keeps %s",
    (input) => expect(scrubText(input)).toBe(input),
  );
});

describe("scrub", () => {
  it("removes private keys at any depth and keeps ids", () => {
    const order = { id: "order_1", customer: { email: "a@example.com", shipping_address: {} } };
    expect(scrub({ order })).toEqual({
      order: { id: "order_1", customer: { email: "[redacted]", shipping_address: "[redacted]" } },
    });
  });

  it("survives a circular value", () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(JSON.stringify(scrub(loop))).toContain("[truncated]");
  });
});

describe("JsonLogger", () => {
  it("writes one clean JSON line per message, above its level", () => {
    const lines: string[] = [];
    const logger = new JsonLogger("warn", (line) => lines.push(line));
    logger.info("ignored");
    logger.error(new Error("Cannot reach a@example.com"), { order_id: "order_1" });
    expect(lines).toHaveLength(1);
    const line = JSON.parse(lines[0]);
    expect(line).toMatchObject({ level: "error", order_id: "order_1" });
    expect(lines[0]).not.toContain("a@example.com");
  });

  it("gives errors, and only errors, to the error tracker without personal data", () => {
    const errors: object[] = [];
    const logger = new JsonLogger(
      "debug",
      () => undefined,
      (error) => errors.push(error),
    );
    logger.warn("Not an error");
    logger.error("Refused for a@example.com", { order_id: "order_1" });
    expect(errors).toEqual([{ message: "Refused for [email]", order_id: "order_1" }]);
  });
});
