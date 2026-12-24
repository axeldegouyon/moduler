import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { PRODUCT_INFO_MODULE } from "..";
import * as models from "../models";
import type ProductInfoModuleService from "../service";

jest.setTimeout(60_000);

moduleIntegrationTestRunner<ProductInfoModuleService>({
  moduleName: PRODUCT_INFO_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    const info = {
      manufacturer_name: "Maker",
      manufacturer_address: "1 Sample Street",
      manufacturer_country: "FR",
      product_identifier: "LOT-1",
      warnings: { fr: "Attention" },
    };

    describe("safety information", () => {
      it("blocks publication until it is complete, naming the missing fields", async () => {
        await expect(service.assertPublishable("prod_1", ["fr"])).rejects.toThrow(
          "manufacturer_name, manufacturer_address",
        );
        await service.saveSafetyInfo("prod_1", info, "user_1", ["fr"]);
        await expect(service.assertPublishable("prod_1", ["fr"])).resolves.toBeUndefined();
      });

      it("replaces the information of a product and records who did it", async () => {
        await service.saveSafetyInfo("prod_1", info, "user_1", ["fr"]);
        await service.saveSafetyInfo("prod_1", info, "user_2", ["fr"]);
        const stored = await service.listProductSafetyInfos({ product_id: "prod_1" });
        expect(stored).toHaveLength(1);
        expect(stored[0].verified_by).toBe("user_2");
      });
    });

    describe("claims", () => {
      const claim = (evidence: string | null) =>
        service.createApprovedClaims({
          product_id: "prod_1",
          locale: "fr",
          claim_text: "Sample claim",
          evidence_ref: evidence,
        });

      it("refuses to approve a claim without evidence", async () => {
        const { id } = await claim(null);
        await expect(service.approveClaim(id, "user_1")).rejects.toThrow("evidence");
        expect(await service.listPublicClaims("prod_1", "fr")).toEqual([]);
      });

      it("shows an approved claim, and hides it again once edited", async () => {
        const { id } = await claim("STUDY-1");
        await service.approveClaim(id, "user_1");
        expect(await service.listPublicClaims("prod_1", "fr")).toEqual(["Sample claim"]);
        await service.editClaim(id, { claim_text: "Stronger claim" });
        expect(await service.listPublicClaims("prod_1", "fr")).toEqual([]);
      });
    });
  },
});
