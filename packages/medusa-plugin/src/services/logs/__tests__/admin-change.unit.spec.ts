import { changedFields, describeChange } from "../admin-change";

describe("describeChange", () => {
  it.each([
    ["POST", "/admin/products", "products.create", null],
    ["POST", "/admin/products/prod_01ABCDEFGHIJ", "products.update", "prod_01ABCDEFGHIJ"],
    ["DELETE", "/admin/products/prod_01ABCDEFGHIJ", "products.delete", "prod_01ABCDEFGHIJ"],
    ["POST", "/admin/orders/order_01ABCDEFGHIJ/cancel", "orders.cancel", "order_01ABCDEFGHIJ"],
    ["POST", "/admin/moduler/settings", "settings.update", null],
    [
      "POST",
      "/admin/moduler/suppliers/sup_01ABCDEFGHIJ/activate",
      "suppliers.activate",
      "sup_01ABCDEFGHIJ",
    ],
    ["POST", "/admin/moduler/accounts", "accounts.create", null],
    ["POST", "/admin/users/me", "users.me.update", null],
  ])("names %s %s", (method, path, action, resourceId) => {
    expect(describeChange(method, path)).toEqual({ action, resourceId });
  });

  it("ignores what changes nothing", () => {
    expect(describeChange("GET", "/admin/orders")).toBeNull();
    expect(describeChange("POST", "/admin/search")).toBeNull();
    expect(describeChange("POST", "/admin/views/orders/configurations")).toBeNull();
  });
});

describe("changedFields", () => {
  it("gives the names and never the values", () => {
    expect(changedFields({ email: "a@example.com", note: "x" })).toEqual(["email", "note"]);
    expect([changedFields(null), changedFields("text"), changedFields([1])]).toEqual([[], [], []]);
  });
});
