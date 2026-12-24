import type { StoreConfig, TransactionalMailer } from "@moduler/config";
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
    analytics: { sinks: [] },
    flags: {},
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
    expect(createMailer(chosen, { mailers: { own } })).not.toBeNull();
    expect(own).toHaveBeenCalledWith(chosen);
    const report = await setupIntegrations(chosen.config, { mailers: { own } }, chosen.env);
    expect(report.created).toEqual(["order_placed"]);
  });

  it("turn on only the sinks that the config names", () => {
    const sink = { purpose: "ANALYTICS" as const, send: async () => ({ status: "SENT" as const }) };
    const sinks = { warehouse: () => sink, unused: () => sink };
    const chosen = { ...context({ analytics: { sinks: ["warehouse"] } }), contacts };
    expect(Object.keys(createEventSinks(chosen, { sinks }))).toEqual(["warehouse"]);
  });

  it("name what is installed when the config asks for something else", () => {
    expect(() => createMailer(context({ email: { adapterKey: "smpt" } }))).toThrow(
      'email.adapterKey: no adapter "smpt" is installed; found dittofeed, smtp',
    );
    const unknown = { ...context({ analytics: { sinks: ["toString"] } }), contacts };
    expect(() => createEventSinks(unknown)).toThrow("found none");
  });
});
