import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import SupplierFulfillmentProvider from "./service";

export default ModuleProvider(Modules.FULFILLMENT, { services: [SupplierFulfillmentProvider] });
