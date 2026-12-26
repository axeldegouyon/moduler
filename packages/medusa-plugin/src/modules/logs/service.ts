import { MedusaService } from "@medusajs/framework/utils";
import { AuditLog, AuthLog } from "./models";

/** What operators changed, and who signed in. */
export default class LogsModuleService extends MedusaService({ AuditLog, AuthLog }) {}
