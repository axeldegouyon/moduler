import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import { PayPalProviderService } from "./service.js";

export default ModuleProvider(Modules.PAYMENT, { services: [PayPalProviderService] });
export { type PayPalOptions, PayPalProviderService } from "./service.js";
