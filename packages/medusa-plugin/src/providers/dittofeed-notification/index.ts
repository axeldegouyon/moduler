import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import DittofeedNotificationProvider from "./service";

export default ModuleProvider(Modules.NOTIFICATION, { services: [DittofeedNotificationProvider] });
