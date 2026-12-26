import { Module } from "@medusajs/framework/utils";
import LogsModuleService from "./service";

export const LOGS_MODULE = "activityLogs";

export default Module(LOGS_MODULE, { service: LogsModuleService });
