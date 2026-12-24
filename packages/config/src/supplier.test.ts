import { describe, expect, it } from "vitest";
import { StatusMap } from "./supplier.js";

describe("StatusMap", () => {
  const map = new StatusMap({ packed: { stage: "PREPARING" }, customs: { hold: true } });

  it("translates a known status to its stage", () => {
    expect(map.translate("packed")).toEqual({
      supplierStatus: "packed",
      stage: "PREPARING",
      onHold: false,
    });
  });

  it("turns a hold status into a hold without a stage", () => {
    const result = map.translate("customs");
    expect(result.onHold).toBe(true);
    expect(result.stage).toBeUndefined();
  });

  it.each(["never-seen", "constructor"])("holds the unknown status %s", (status) => {
    const result = map.translate(status);
    expect(result.onHold).toBe(true);
    expect(result.holdReason).toContain(status);
  });
});
