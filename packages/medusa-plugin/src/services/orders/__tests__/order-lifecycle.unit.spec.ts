import type { StoreOrder } from "../../store/order-reader";
import { OrderLifecycle } from "../order-lifecycle";

const NOW = new Date("2026-01-01T12:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

interface Waiting {
  order_id: string;
  attempts: number;
  next_attempt_at: Date;
  alerted_at: Date | null;
  last_error: string | null;
}

/** The lifecycle of one order, with its database and its supplier in memory. */
function build(order: Partial<StoreOrder> = {}) {
  const current = {
    id: "order_1",
    number: 7,
    status: "pending",
    total: 20,
    payments: [],
    ...order,
  };
  const waiting = new Map<string, Waiting>();
  const routed: string[] = [];
  const supply = {
    expectRouting: async (order_id: string, next_attempt_at: Date) => {
      if (waiting.has(order_id)) return;
      waiting.set(order_id, {
        order_id,
        next_attempt_at,
        attempts: 0,
        alerted_at: null,
        last_error: null,
      });
    },
    listUnroutedOrders: async (filters: { order_id?: string; next_attempt_at?: { $lte: Date } }) =>
      [...waiting.values()].filter((row) =>
        filters.order_id
          ? row.order_id === filters.order_id
          : row.next_attempt_at <= filters.next_attempt_at!.$lte,
      ),
    updateUnroutedOrders: async (row: Partial<Waiting> & { order_id: string }) =>
      void waiting.set(row.order_id, { ...waiting.get(row.order_id)!, ...row }),
    deleteUnroutedOrders: async (ids: string[]) => ids.forEach((id) => waiting.delete(id)),
    listSupplierOrders: async () => routed.map((order_id) => ({ order_id })),
  };
  const route = jest.fn(async (id: string) => void routed.push(id));
  const raise = jest.fn(async () => undefined);
  const lifecycle = new OrderLifecycle({
    container: { resolve: () => ({ warn: () => undefined }) },
    orders: { read: async () => current, listIds: async () => [current.id] },
    routing: { route },
    lock: { run: (_id: string, change: () => Promise<unknown>) => change() },
    alerts: { raise },
    supply,
  } as never);
  return { lifecycle, current, waiting, route, raise };
}

describe("OrderLifecycle", () => {
  it("finds a recent order that nothing recorded", async () => {
    const { lifecycle, waiting, route } = build({ total: 0 });
    expect(await lifecycle.recover(NOW)).toBe(1);
    expect(route).toHaveBeenCalledWith("order_1");
    expect(waiting.size).toBe(0);
    expect(await lifecycle.recover(NOW)).toBe(0);
  });

  it("does not send an order without a payment, and says so after three attempts", async () => {
    const { lifecycle, current, waiting, route, raise } = build();
    for (const minutes of [0, 5]) await lifecycle.recover(later(minutes));
    expect(raise).not.toHaveBeenCalled();
    await lifecycle.recover(later(15));
    expect(raise).toHaveBeenCalledTimes(1);
    expect(raise).toHaveBeenCalledWith("paymentFailed", { number: expect.anything() });
    expect(route).not.toHaveBeenCalled();
    expect(waiting.get("order_1")).toMatchObject({
      attempts: 3,
      last_error: "The order has no payment",
      next_attempt_at: later(35),
    });
    current.status = "canceled";
    await lifecycle.recover(later(35));
    expect(waiting.size).toBe(0);
    expect(route).not.toHaveBeenCalled();
  });

  it("tries again at least once an hour, and never keeps an address in the error", async () => {
    const { lifecycle, waiting, route } = build({ total: 0 });
    route.mockRejectedValue(new Error("refused for buyer@example.com"));
    let at = 0;
    for (let attempt = 0; attempt < 12; attempt++) {
      await lifecycle.recover(later(at));
      const next = (waiting.get("order_1")!.next_attempt_at.getTime() - NOW.getTime()) / 60_000;
      expect(next - at).toBeLessThanOrEqual(60);
      at = next;
    }
    expect(waiting.get("order_1")!.last_error).toBe("refused for [email]");
  });
});
