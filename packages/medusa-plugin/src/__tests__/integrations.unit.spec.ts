import type { StoreConfig, TransactionalMailer } from "@modulerjs/config";
import {
  createEventSinks,
  createMailer,
  createMarketing,
  setupIntegrations,
} from "../integrations";

const context = (over: object) => ({
  config: {
    email: { adapterKey: "none" },
    marketing: { adapterKey: "none" },
    integrations: [],
    ...over,
  } as unknown as StoreConfig,
  env: { OWN_KEY: "secret" },
});
const contacts = { resolve: async () => null };

describe("integrations", () => {
  it("are all optional", async () => {
    expect(createMailer(context({}))).toBeNull();
    expect(createMarketing(context({}))).toBeNull();
    expect(createEventSinks({ ...context({}), contacts })).toEqual({});
    expect(await setupIntegrations(context({}).config)).toEqual({ created: [], toStart: [] });
  });

  it("come from the store when its config names one it installs", async () => {
    const setup = async () => ({ created: ["order_placed"], toStart: [] });
    const own = jest.fn((): TransactionalMailer => ({ send: async () => undefined, setup }));
    const chosen = context({ email: { adapterKey: "own" } });
    expect(createMailer(chosen, { email: { own } })).not.toBeNull();
    expect(own).toHaveBeenCalledWith(chosen);
    const report = await setupIntegrations(chosen.config, { email: { own } }, chosen.env);
    expect(report.created).toEqual(["order_placed"]);
  });

  it("receive events only when the config names them and they have a server part", () => {
    const sink = { purpose: "ANALYTICS" as const, send: async () => ({ status: "SENT" as const }) };
    const analytics = { warehouse: () => sink, unused: () => sink };
    const integrations = [
      { family: "analytics", name: "warehouse", receivesEvents: true },
      { family: "analytics", name: "browserOnly", receivesEvents: false },
      { family: "marketing", name: "own", receivesEvents: false },
    ];
    const chosen = { ...context({ integrations }), contacts };
    expect(Object.keys(createEventSinks(chosen, { analytics }))).toEqual(["warehouse"]);
    expect(() => createEventSinks(chosen, {})).toThrow(
      'analytics.adapterKeys: no adapter "warehouse" is installed; found none',
    );
  });

  it("name what is installed when the config asks for something else", () => {
    const own = () => ({ send: async () => undefined });
    expect(() =>
      createMailer(context({ email: { adapterKey: "smpt" } }), { email: { own } }),
    ).toThrow('email.adapterKey: no adapter "smpt" is installed; found own');
  });
});
