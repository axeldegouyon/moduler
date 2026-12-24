import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { REPORTING_MODULE } from "..";
import { AdSpendDay, PnlDayNote } from "../models";
import type ReportingModuleService from "../service";

jest.setTimeout(60_000);

moduleIntegrationTestRunner<ReportingModuleService>({
  moduleName: REPORTING_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: [AdSpendDay, PnlDayNote],
  testSuite: ({ service }) => {
    describe("reporting", () => {
      it("replaces the spend of a day and channel instead of adding to it", async () => {
        const row = { day: "2026-01-05", channel: "meta" as const, currency_code: "eur" };
        await service.importAdSpend([{ ...row, amount: 100 }], "csv");
        await service.importAdSpend(
          [
            { ...row, amount: 120 },
            { ...row, channel: "google", amount: 30 },
          ],
          "csv",
        );
        const stored = await service.listAdSpendDays({ day: "2026-01-05" });
        expect(stored.map((spend) => [spend.channel, Number(spend.amount)]).sort()).toEqual([
          ["google", 30],
          ["meta", 120],
        ]);
      });

      it("keeps one note per day", async () => {
        await service.saveNote("2026-01-05", "Stock issue", "user_1");
        await service.saveNote("2026-01-05", "Carrier strike", "user_2");
        const notes = await service.listPnlDayNotes({});
        expect(notes).toMatchObject([{ cause: "Carrier strike", updated_by: "user_2" }]);
      });
    });
  },
});
