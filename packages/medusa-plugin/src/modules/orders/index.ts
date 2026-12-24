import { Module } from "@medusajs/framework/utils";
import CustomerOrdersModuleService from "./service";

export const CUSTOMER_ORDERS_MODULE = "customer_orders";

export default Module(CUSTOMER_ORDERS_MODULE, { service: CustomerOrdersModuleService });
