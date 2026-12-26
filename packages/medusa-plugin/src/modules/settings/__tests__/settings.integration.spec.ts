import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { type BaseConfig, defaultSettings, SETTINGS, SettingsError } from "@modulerjs/config";
import { SETTINGS_MODULE } from "..";
import { StoreSetting } from "../models";
import type SettingsModuleService from "../service";

jest.setTimeout(60_000);

const base = { regions: [{ currency: "eur" }], payments: {} } as unknown as BaseConfig;

moduleIntegrationTestRunner<SettingsModuleService>({
  moduleName: SETTINGS_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: [StoreSetting],
  testSuite: ({ service }) => {
    // The database is new for each test, but not the service and what it remembers.
    beforeEach(() => service.latest());

    it("writes every setting of a new store, with the operator's answers", async () => {
      const { added } = await service.fill(base, { "identity.name": "Other Store" });
      expect(added).toHaveLength(SETTINGS.length);
      const rows = await service.rowsByKey();
      expect(rows.size).toBe(SETTINGS.length);
      expect(rows.get("identity.name")).toMatchObject({ value: "Other Store", updated_by: null });
      expect(rows.get("returns.windowDays")?.value).toBe(14);
      expect(rows.get("lifecycle.abandonedCartHours")?.value).toEqual([1, 24, 72]);
      expect(rows.get("flags.reviews")?.value).toBe(true);
      expect(rows.get("payments.payLaterMinimum")?.value).toBeNull();
      expect((await service.current()).identity.name).toBe("Other Store");
    });

    it("adds what a new version needs, and leaves the other values alone", async () => {
      await service.fill(base);
      await service.change(base, { "returns.windowDays": 30 }, "user_1");
      await service.deleteStoreSettings(["flags.reviews"]);
      const { added } = await service.fill(base, { "returns.windowDays": 20 });
      expect(added).toEqual(["flags.reviews"]);
      expect((await service.latest()).returns.windowDays).toBe(30);
    });

    it("reports a value that this version refuses, and uses its default", async () => {
      await service.fill(base);
      await service.updateStoreSettings({ key: "returns.windowDays", value: 3 as never });
      expect((await service.fill(base)).refused).toEqual(["returns.windowDays"]);
      expect((await service.latest()).returns.windowDays).toBe(14);
    });

    it("changes several settings at once, or none", async () => {
      await service.fill(base);
      const { before, after } = await service.change(
        base,
        { "shipping.freeOver": { eur: 60 }, "identity.supportEmail": "help@example.com" },
        "user_1",
      );
      expect(before.shipping.freeOver).toEqual({});
      expect(after.shipping.freeOver).toEqual({ eur: 60 });
      expect((await service.rowsByKey()).get("identity.supportEmail")).toMatchObject({
        value: "help@example.com",
        updated_by: "user_1",
      });
      const wrong = { "identity.name": "Not saved", "returns.windowDays": 3 };
      await expect(service.change(base, wrong, "user_1")).rejects.toThrow(SettingsError);
      expect((await service.latest()).identity.name).toBe("Sample Store");
      const reset = await service.change(base, { "shipping.freeOver": null }, "user_1");
      expect(reset.after).toEqual({
        ...defaultSettings(),
        identity: { ...defaultSettings().identity, supportEmail: "help@example.com" },
      });
    });

    it("keeps the changes that two operators save together", async () => {
      await service.fill(base);
      await Promise.all([
        service.change(base, { "retention.eventDays": 60 }, "user_1"),
        service.change(base, { "lifecycle.browseRepeatDays": 20 }, "user_2"),
      ]);
      const { retention, lifecycle } = await service.latest();
      expect([retention.eventDays, lifecycle.browseRepeatDays]).toEqual([60, 20]);
    });

    it("gives the same object until a setting changes", async () => {
      await service.fill(base);
      const settings = await service.current();
      expect(await service.current()).toBe(settings);
      const { after } = await service.change(base, { "returns.windowDays": 30 }, "user_1");
      expect(after).not.toBe(settings);
      expect(await service.current()).toBe(after);
    });
  },
});
