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
    expect(text).toContain('"sink":"marketing","count":2');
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
    await new OperatorAlerts(logger, [broken, working]).raise("orderByHand", { number: 1001 });
    expect(working).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledTimes(2);
  });

  it("speaks the language of the operators, and English in the logs", async () => {
    const logger = { error: jest.fn() };
    const channel = jest.fn(async () => undefined);
    await new OperatorAlerts(logger, [channel], "fr").raise("orderByHand", { number: 1001 });
    expect(channel).toHaveBeenCalledWith({
      title: "Une commande doit être passée à la main",
      description: "La commande 1001 n’a pas pu être transmise au fournisseur",
    });
    expect(logger.error).toHaveBeenCalledWith(
      "Operator alert: An order needs to be placed by hand",
      { alert: "Order 1001 could not be sent to the supplier" },
    );
  });
});
