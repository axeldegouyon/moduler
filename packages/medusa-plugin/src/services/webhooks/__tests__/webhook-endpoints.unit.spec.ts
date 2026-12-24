import { decrypt } from "../../../lib/crypto";
import { WebhookEndpoints } from "../webhook-endpoints";

const KEY = "test-encryption-key";

describe("WebhookEndpoints", () => {
  const send = jest.fn().mockResolvedValue({ status: "SENT", responseCode: 204 });
  const events = {
    createWebhookEndpoints: jest.fn(async (values: object) => ({ id: "whend_1", ...values })),
    updateWebhookEndpoints: jest.fn(),
    retrieveWebhookEndpoint: jest.fn(async () => ({
      id: "whend_1",
      url: "https://crm.example.com/hook",
      event_types: ["order.placed"],
      purpose: "OPERATIONS",
      secret_encrypted: "old",
    })),
  };
  const forEndpoint = jest.fn(() => ({ purpose: null, send }));
  const endpoints = new WebhookEndpoints(events as never, { forEndpoint } as never, KEY);
  const input = {
    url: "https://crm.example.com/hook",
    eventTypes: ["order.placed" as const],
    purpose: "OPERATIONS" as const,
  };
  beforeEach(() => jest.clearAllMocks());

  it("shows the secret once and stores it encrypted, with who added it", async () => {
    const { secret } = await endpoints.create(input, "user_1");
    const [stored] = events.createWebhookEndpoints.mock.calls[0] as unknown as [
      { secret_encrypted: string; updated_by: string },
    ];
    expect(JSON.stringify(stored)).not.toContain(secret);
    expect(decrypt(stored.secret_encrypted, KEY)).toBe(secret);
    expect(stored.updated_by).toBe("user_1");
  });

  it.each([
    "http://crm.example.com",
    "https://127.0.0.1/hook",
    "https://169.254.169.254/latest",
    "https://localhost/hook",
    "https://user:pass@crm.example.com",
  ])("refuses the address %s", async (url) => {
    await expect(endpoints.create({ ...input, url }, "user_1")).rejects.toThrow("refused");
    await expect(endpoints.update("whend_1", { url }, "user_1")).rejects.toThrow("refused");
  });

  it("keeps behaviour events for endpoints that need marketing consent", async () => {
    const eventTypes = ["order.placed" as const, "cart.abandoned" as const];
    await expect(endpoints.create({ ...input, eventTypes }, "user_1")).rejects.toThrow(
      "cart.abandoned",
    );
    await endpoints.create({ ...input, eventTypes, purpose: "MARKETING" }, "user_1");
  });

  it("clears the failures of an endpoint that is turned on again", async () => {
    await endpoints.update("whend_1", { isActive: true }, "user_1");
    expect(events.updateWebhookEndpoints).toHaveBeenCalledWith(
      expect.objectContaining({ is_active: true, consecutive_failures: 0 }),
    );
  });

  it("sends a test event without data", async () => {
    expect(await endpoints.sendTest("whend_1")).toEqual({ accepted: true, responseCode: 204 });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ name: "webhook.test", properties: {} }),
    );
  });
});
