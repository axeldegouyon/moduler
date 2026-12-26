import type { InputConfigWithArrayModules } from "@medusajs/framework/types";
import {
  assertSecrets,
  type IntegrationAdapters,
  type PaymentContext,
  type PaymentProviderModule,
  type StoreConfig,
  storeUrl,
} from "@modulerjs/config";
import { createMailer } from "../integrations";
import { chooseAdapter } from "../lib/adapters";
import { SETTINGS_MODULE } from "../modules/settings";
import { SUPPLY_MODULE } from "../modules/supply";
import { JsonLogger, type LoggedError } from "../lib/logger";
import { type ModulerPluginOptions, PLUGIN_NAME } from "../runtime";

type Env = Readonly<Record<string, string | undefined>>;
type Provider = { resolve: string; id: string; options?: Record<string, unknown> };

export interface ModulerMedusaOptions extends ModulerPluginOptions {
  env?: Env;
  /** Sends an error to the store's error tracker; it holds no personal data. */
  onError?: (error: LoggedError) => void;
}

/**
 * Build the Medusa config of a store. Pass the result to Medusa's `defineConfig`.
 *
 * @param options The store config, the adapters it installs and its error tracker.
 * @returns The input of `defineConfig`.
 * @throws {StoreConfigError} If a secret the config needs is not set; the message names it.
 */
export function modulerMedusaConfig(options: ModulerMedusaOptions): InputConfigWithArrayModules {
  const { config, supplierConnectors, integrations, env = process.env } = options;
  const { onError } = options;
  // An image is built without any secret; the app that starts from it needs them all.
  const isBuild = process.argv.slice(2).includes("build");
  if (!isBuild) assertSecrets(config, env);
  const storefront = storeUrl(config);
  const adminUrl = env.ADMIN_URL ?? "http://localhost:9000";
  const redisUrl = env.REDIS_URL;
  const logger = new JsonLogger(env.LOG_LEVEL, undefined, onError);
  if (!isBuild && env.NODE_ENV === "production" && config.email.adapterKey === "none") {
    logger.warn("No email is sent: STORE_EMAIL_ADAPTER_KEY names no service");
  }

  return {
    logger: logger as never,
    projectConfig: {
      databaseUrl: env.DATABASE_URL,
      ...(redisUrl && { redisUrl }),
      ...(env.WORKER_MODE && { workerMode: env.WORKER_MODE as "shared" | "worker" | "server" }),
      http: {
        storeCors: storefront,
        adminCors: adminUrl,
        authCors: `${storefront},${adminUrl}`,
        jwtSecret: env.JWT_SECRET,
        cookieSecret: env.COOKIE_SECRET,
        // Customers and affiliates sign in with an email link only, so their email is verified.
        authMethodsPerActor: { user: ["emailpass"], customer: [], affiliate: [] },
      },
    },
    // The admin is served by the backend itself, whatever its address.
    admin: { disable: env.DISABLE_ADMIN === "true", backendUrl: "/" },
    plugins: [{ resolve: PLUGIN_NAME, options: { config, supplierConnectors, integrations } }],
    modules: [
      {
        resolve: "@medusajs/medusa/auth",
        options: {
          providers: [{ resolve: "@medusajs/medusa/auth-emailpass", id: "emailpass" }],
          // Operators must have a second factor; its secrets are encrypted at rest.
          mfa: { encryption_key: env.MODULER_ENCRYPTION_KEY },
        },
      },
      {
        resolve: "@medusajs/medusa/fulfillment",
        dependencies: [SUPPLY_MODULE, SETTINGS_MODULE],
        options: {
          providers: [
            {
              resolve: `${PLUGIN_NAME}/providers/supplier-fulfillment`,
              id: "supplier",
            },
          ],
        },
      },
      {
        resolve: "@medusajs/medusa/file",
        options: { providers: [fileProvider(storefront, env)] },
      },
      {
        resolve: "@medusajs/medusa/payment",
        options: {
          providers: paymentProviders({ config, env }, integrations),
        },
      },
      {
        resolve: "@medusajs/medusa/notification",
        dependencies: [SETTINGS_MODULE],
        options: { providers: notificationProviders(options, env) },
      },
      { resolve: "@medusajs/medusa/translation" },
      ...(redisUrl ? redisModules(redisUrl, config.cache.catalogSeconds) : []),
    ],
    // Medusa's switch is for all its queries; the provider of this cache keeps the catalog only.
    featureFlags: { caching: Boolean(redisUrl) && config.cache.catalog },
  } as InputConfigWithArrayModules;
}

/**
 * List how the store is paid: Stripe, and the payment integrations it uses.
 *
 * @param context The store config and its secrets.
 * @param adapters What the store installs. One named "stripe" replaces Medusa's.
 * @returns The providers. The id of each one is its name in the config.
 * @throws {Error} If the config uses an integration that is not installed.
 */
function paymentProviders(context: PaymentContext, adapters: IntegrationAdapters = {}): Provider[] {
  const installed = { stripe: stripeProvider, ...adapters.payments };
  const { payments, integrations } = context.config;
  const names = [
    ...(payments.stripe ? ["stripe"] : []),
    ...integrations.filter(({ family }) => family === "payments").map(({ name }) => name),
  ];
  return names.map((name) => ({
    ...chooseAdapter("payments.providers", name, installed)(context),
    id: name,
  }));
}

/** @param context The store config and its secrets. @returns Medusa's provider for Stripe. */
function stripeProvider({ config, env }: PaymentContext): PaymentProviderModule {
  const stripe = config.payments.stripe!;
  return {
    resolve: "@medusajs/medusa/payment-stripe",
    options: {
      apiKey: env.STRIPE_API_KEY,
      webhookSecret: env.STRIPE_WEBHOOK_SECRET,
      automaticPaymentMethods: true,
      capture: true,
      paymentMethodConfiguration: stripe.paymentMethodConfiguration,
    },
  };
}

/**
 * Choose where pictures are kept: a bucket when one is set, otherwise the server's disk,
 * whose pictures the storefront serves under `/static`.
 *
 * @param storeUrl The store's address.
 * @param env The environment.
 * @returns The file provider.
 */
function fileProvider(storeUrl: string, env: Env): Provider {
  if (!env.S3_BUCKET) {
    return {
      resolve: "@medusajs/medusa/file-local",
      id: "local",
      options: { backend_url: `${storeUrl}/static` },
    };
  }
  return {
    resolve: "@medusajs/medusa/file-s3",
    id: "s3",
    options: {
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      file_url: env.S3_FILE_URL,
      access_key_id: env.S3_ACCESS_KEY_ID,
      secret_access_key: env.S3_SECRET_ACCESS_KEY,
    },
  };
}

/**
 * Choose how notifications leave Medusa.
 *
 * @param options The store config and the adapters it installs.
 * @param env The secrets.
 * @returns The feed of the admin, and the store's mailer.
 */
function notificationProviders(
  { config, integrations }: ModulerPluginOptions,
  env: Env,
): Provider[] {
  const local = (channels: string[]) => ({
    resolve: "@medusajs/medusa/notification-local",
    id: "local",
    options: { name: "local", channels },
  });
  // Without a mailer, as in development, emails are recorded in the admin and not sent.
  if (config.email.adapterKey === "none") return [local(["feed", "email"])];
  return [
    local(["feed"]),
    {
      resolve: `${PLUGIN_NAME}/providers/mailer-notification`,
      id: "mailer",
      options: {
        channels: ["email"],
        config,
        createMailer: (current: StoreConfig) =>
          createMailer({ config: current, env }, integrations)!,
      },
    },
  ];
}

/**
 * @param redisUrl The address of Redis.
 * @param cacheSeconds How long the cache keeps an entry.
 * @returns The modules that share state through it.
 */
function redisModules(redisUrl: string, cacheSeconds: number) {
  return [
    {
      resolve: "@medusajs/medusa/caching",
      options: {
        ttl: cacheSeconds,
        providers: [
          {
            resolve: `${PLUGIN_NAME}/providers/catalog-cache`,
            id: "catalog-cache",
            is_default: true,
            options: { redisUrl },
          },
        ],
      },
    },
    { resolve: "@medusajs/medusa/event-bus-redis", options: { redisUrl } },
    {
      resolve: "@medusajs/medusa/workflow-engine-redis",
      options: { redis: { redisUrl } },
    },
    {
      resolve: "@medusajs/medusa/locking",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/locking-redis",
            id: "locking-redis",
            is_default: true,
            options: { redisUrl },
          },
        ],
      },
    },
  ];
}
