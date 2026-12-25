import redisCache from "@medusajs/medusa/caching-redis";
import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import { catalogOnly } from "./service";

const { services, loaders } = redisCache as unknown as {
  services: Parameters<typeof catalogOnly>;
  loaders: [];
};

export default ModuleProvider(Modules.CACHING, {
  services: [catalogOnly(services[0]) as never],
  loaders,
});
