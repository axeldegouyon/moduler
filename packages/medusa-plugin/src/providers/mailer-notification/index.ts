import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import MailerNotificationProvider from "./service";

export default ModuleProvider(Modules.NOTIFICATION, { services: [MailerNotificationProvider] });
