import { Module } from "@medusajs/framework/utils";
import ProductInfoModuleService from "./service";

export const PRODUCT_INFO_MODULE = "product_info";

export default Module(PRODUCT_INFO_MODULE, { service: ProductInfoModuleService });
