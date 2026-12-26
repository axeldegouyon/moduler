import { publicSettings, type StoreSettings } from "@modulerjs/config";
import { describe, expect, it, vi } from "vitest";
import { baseConfig, storeConfig } from "../testing/fixtures.js";
import { LiveConfig } from "./live-config.js";

const settings = publicSettings(storeConfig() as StoreSettings);

describe("LiveConfig", () => {
  it("puts the settings of the backend together with the rest of the store", async () => {
    const call = vi.fn().mockResolvedValue(settings);
    const { base, read } = new LiveConfig(baseConfig(), { call });
    expect(await read()).toMatchObject({
      identity: { id: "example", domain: base.identity.domain, name: "Example" },
      payments: { providers: ["system"] },
      flags: { subscriptions: true },
    });
    expect(call).toHaveBeenCalledWith("/store/moduler/settings", { cacheTag: "settings" });
  });

  it("keeps a feature off when the server lacks what it needs", async () => {
    const base = baseConfig({ env: { STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "" } });
    const { read } = new LiveConfig(base, { call: vi.fn().mockResolvedValue(settings) });
    expect((await read()).flags).toMatchObject({ subscriptions: false, oneClickBuy: false });
  });
});
