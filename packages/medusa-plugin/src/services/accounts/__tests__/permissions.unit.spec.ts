import { isAllowed } from "../permissions";
import { growingWait, networkOf } from "../sign-in-guard";

describe("isAllowed", () => {
  const may = (role: Parameters<typeof isAllowed>[0], request: string) => {
    const [method, path] = request.split(" ") as [string, string];
    return isAllowed(role, method, path);
  };

  it("gives owners everything, except Medusa's screens of the accounts", () => {
    for (const request of [
      "POST /admin/moduler/settings",
      "POST /admin/moduler/accounts",
      "GET /admin/moduler/logs/audit",
      "POST /admin/api-keys",
      "DELETE /admin/something-new/x",
    ]) {
      expect([request, may("OWNER", request)]).toEqual([request, true]);
    }
    for (const request of ["DELETE /admin/users/user_1", "POST /admin/invites"]) {
      expect([request, may("OWNER", request)]).toEqual([request, false]);
    }
  });

  it("keeps managers out of the accounts, the settings and the suppliers", () => {
    for (const request of [
      "POST /admin/products",
      "POST /admin/orders/order_1/cancel",
      "POST /admin/moduler/supplier/sync",
      "GET /admin/regions",
    ]) {
      expect([request, may("MANAGER", request)]).toEqual([request, true]);
    }
    for (const request of [
      "GET /admin/users",
      "GET /admin/invites",
      "GET /admin/api-keys",
      "POST /admin/regions/reg_1",
      "POST /admin/stores/store_1",
      "POST /admin/tax-rates",
      "GET /admin/moduler/accounts",
      "GET /admin/moduler/logs/auth",
      "GET /admin/moduler/settings",
      "GET /admin/moduler/suppliers",
      "POST /admin/moduler/webhooks",
      "GET /admin/something-new",
    ]) {
      expect([request, may("MANAGER", request)]).toEqual([request, false]);
    }
  });

  it("gives support the orders and the customers only", () => {
    for (const request of [
      "GET /admin/orders",
      "POST /admin/orders/order_1/fulfillments",
      "POST /admin/payments/pay_1/refund",
      "POST /admin/customers/cus_1",
      "GET /admin/products",
      "GET /admin/moduler/supplier-orders",
    ]) {
      expect([request, may("SUPPORT", request)]).toEqual([request, true]);
    }
    for (const request of [
      "POST /admin/products/prod_1",
      "GET /admin/campaigns",
      "GET /admin/moduler/economics",
      "GET /admin/moduler/affiliates",
      "GET /admin/moduler/reviews",
      "POST /admin/uploads",
      "GET /admin/users",
    ]) {
      expect([request, may("SUPPORT", request)]).toEqual([request, false]);
    }
  });

  it("leaves their own profile to people without a role, and nothing else", () => {
    expect(may(null, "POST /admin/users/me")).toBe(true);
    expect(may(null, "GET /admin/orders")).toBe(false);
    expect(may(null, "GET /admin/users/me/../../orders")).toBe(false);
  });

  it("is not misled by the way a path is written", () => {
    for (const path of [
      "/admin/ORDERS/../users",
      "/admin//users",
      "/admin/orders%2f..%2fusers",
      "/admin/Users",
    ]) {
      expect([path, isAllowed("SUPPORT", "GET", path)]).toEqual([path, false]);
    }
  });
});

describe("the waits", () => {
  it("doubles up to a limit", () => {
    const wait = (failures: number) => growingWait(failures, 5, 5, 900);
    expect([0, 4, 5, 6, 12, 13, 500].map(wait)).toEqual([0, 0, 5, 10, 640, 900, 900]);
  });

  it("treats the addresses of one IPv6 network as one", () => {
    expect(networkOf("2001:db8:0:1::1")).toBe(networkOf("2001:0db8:0000:0001:ffff:1:2:3"));
    expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0");
    expect(networkOf("2001:db8:0:2::1")).not.toBe(networkOf("2001:db8:0:1::1"));
    expect(networkOf("::ffff:192.0.2.1")).toBe("192.0.2.1");
    expect(networkOf("192.0.2.1")).toBe("192.0.2.1");
  });
});
