import { defineServer } from "@modulerjs/config";
import paymentSandbox from "./index.ts";
import { SandboxPaymentProvider } from "./service.ts";

export { type SandboxPaymentOptions, SandboxPaymentProvider } from "./service.ts";

export default defineServer(paymentSandbox, ({ settings }) => ({
  createProvider: (cradle) => new SandboxPaymentProvider(cradle, settings),
}));
