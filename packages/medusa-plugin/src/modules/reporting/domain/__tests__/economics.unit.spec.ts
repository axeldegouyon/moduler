import { dailyPnl, productEconomics } from "../economics";

const settings = {
  paymentFeePercent: 2,
  paymentFeeFixed: 0.5,
  returnAllowancePercent: 5,
  targetProfitPerOrder: 10,
  breakEvenRoasAlert: 2.5,
  marginFloorPercent: 20,
};

describe("productEconomics", () => {
  it("computes the margin and the ad performance it needs", () => {
    const result = productEconomics({ price: 100, unitCost: 30, shippingCost: 12.5 }, settings);
    expect(result).toEqual({
      price: 100,
      cogs: 42.5,
      paymentFees: 2.5,
      returnAllowance: 5,
      contributionMargin: 50,
      contributionMarginPercent: 50,
      breakEvenRoas: 2,
      breakEvenCpa: 50,
      targetRoas: 2.5,
    });
  });

  it("has no break-even for a product sold at a loss", () => {
    const result = productEconomics({ price: 10, unitCost: 12, shippingCost: 0 }, settings);
    expect(result).toMatchObject({ breakEvenRoas: null, breakEvenCpa: 0, targetRoas: null });
  });
});

describe("dailyPnl", () => {
  const totals = {
    day: "2026-01-05",
    revenue: 1000,
    orders: 10,
    cogs: 300,
    shipping: 50,
    refunds: 25,
  };

  it("subtracts every cost and computes the MER", () => {
    const result = dailyPnl({ ...totals, adSpend: { meta: 150, google: 100 } }, settings);
    expect(result).toMatchObject({
      paymentFees: 25,
      totalAdSpend: 250,
      mer: 4,
      contributionProfit: 350,
    });
  });

  it("has no MER on a day without ad spend", () => {
    expect(dailyPnl({ ...totals, adSpend: {} }, settings).mer).toBeNull();
  });
});
