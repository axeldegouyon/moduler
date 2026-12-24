import { OperatorAlerts } from "../../alerts/operator-alerts";
import { EventDispatcher } from "../event-dispatcher";

const delivery = (id: string, over = {}) => ({
  id,
  sink: "marketing",
  endpoint: null,
  event: {
    event_id: id,
    name: "order.placed",
    schema_version: 1,
    occurred_at: new Date(),
    subject_id: "s",
    customer_id: null,
    properties: { order_number: 1001 },
  },
  ...over,
});

const setup = (send: () => Promise<object>, outcome: object) => {
  const events = {
    claimDueDeliveries: jest.fn().mockResolvedValueOnce([delivery("a"), delivery("b")]),
    recordDelivery: jest.fn(async (..._args: unknown[]) => outcome),
  };
  const alerts = { raise: jest.fn(async (..._args: unknown[]) => undefined) };
  const sinks = { forName: () => ({ purpose: null, send }), forEndpoint: jest.fn() };
  const dispatcher = new EventDispatcher(events as never, sinks as never, alerts, 50);
  return { dispatcher, events, alerts };
};

describe("EventDispatcher", () => {
  it("records each result", async () => {
    const { dispatcher, events, alerts } = setup(async () => ({ status: "SENT" }), {
      status: "SENT",
      disabledEndpointId: null,
    });
    expect(await dispatcher.dispatchPending()).toBe(2);
    expect(events.recordDelivery).toHaveBeenCalledWith("a", { status: "SENT" }, 50);
    expect(alerts.raise).not.toHaveBeenCalled();
  });

  it("turns an unexpected error into a retry, without stopping the others", async () => {
    const send = jest
      .fn()
      .mockRejectedValueOnce(new Error("bug"))
      .mockResolvedValue({ status: "SENT" });
    const { dispatcher, events } = setup(send, { status: "PENDING", disabledEndpointId: null });
    await dispatcher.dispatchPending();
    expect(events.recordDelivery.mock.calls.map(([, result]) => result)).toEqual([
      { status: "RETRY" },
      { status: "SENT" },
    ]);
  });

  it("alerts once per sink with an order number, and once per disabled endpoint", async () => {
    const { dispatcher, alerts } = setup(async () => ({ status: "RETRY" }), {
      status: "FAILED",
      disabledEndpointId: "whend_1",
    });
    await dispatcher.dispatchPending();
    const text = JSON.stringify(alerts.raise.mock.calls);
    expect(text).toContain("2 to marketing failed");
    expect(text).toContain("order 1001");
    expect(alerts.raise).toHaveBeenCalledTimes(3);
    expect(text).toContain("whend_1");
  });
});

describe("OperatorAlerts", () => {
  it("survives a channel that fails", async () => {
    const logger = { error: jest.fn() };
    const working = jest.fn(async () => undefined);
    const broken = async () => {
      throw new Error("down");
    };
    await new OperatorAlerts(logger, [broken, working]).raise({ title: "t", description: "d" });
    expect(working).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledTimes(2);
  });
});
