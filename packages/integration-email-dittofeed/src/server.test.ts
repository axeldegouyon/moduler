import type { StoreConfig } from "@modulerjs/config";
import { DittofeedClient } from "@modulerjs/integration-marketing-dittofeed/server";
import { expect, it, vi } from "vitest";
import { DittofeedMailer } from "./server.js";

it("sends each email as an event, with what its journey needs to reach the person", async () => {
  const http = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
  const client = new DittofeedClient(
    {
      url: "http://dittofeed:3000",
      workspaceId: "ws",
      writeKey: "Basic key",
      adminKey: "admin",
      signingSecret: "secret",
    },
    http,
  );
  await new DittofeedMailer({ config: {} as StoreConfig, env: {} }, client).send({
    messageId: "m1",
    template: "order_placed",
    to: "shopper@example.com",
    locale: "fr",
    data: { order_number: 7 },
  });
  expect(JSON.parse(String(http.mock.calls[0]![1]!.body))).toMatchObject({
    messageId: "m1",
    event: "transactional.order_placed",
    properties: { order_number: 7, email: "shopper@example.com", locale: "fr" },
  });
});
