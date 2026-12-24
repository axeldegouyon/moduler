import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import { PayPalProviderService } from "./provider";

export default ModuleProvider(Modules.PAYMENT, { services: [PayPalProviderService] });
export * from "./client";
export { type PayPalOptions, PayPalProviderService } from "./provider";
