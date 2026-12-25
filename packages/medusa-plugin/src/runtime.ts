import { container as rootContainer } from "@medusajs/framework";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { IntegrationAdapters, StoreConfig, SupplierGatewayFactory } from "@modulerjs/config";
import { MarketingSink } from "./adapters/marketing-sink";
import { OrderEmailSink } from "./adapters/order-email-sink";
import { createEventSinks, createMarketing } from "./integrations";
import { AFFILIATES_MODULE } from "./modules/affiliates";
import type AffiliatesModuleService from "./modules/affiliates/service";
import { EVENTS_MODULE } from "./modules/events";
import type EventsModuleService from "./modules/events/service";
import { CUSTOMER_ORDERS_MODULE } from "./modules/orders";
import type CustomerOrdersModuleService from "./modules/orders/service";
import { PRODUCT_INFO_MODULE } from "./modules/product-info";
import type ProductInfoModuleService from "./modules/product-info/service";
import { REPORTING_MODULE } from "./modules/reporting";
import type ReportingModuleService from "./modules/reporting/service";
import { REVIEWS_MODULE } from "./modules/reviews";
import type ReviewsModuleService from "./modules/reviews/service";
import { SUBSCRIPTIONS_MODULE } from "./modules/subscriptions";
import type SubscriptionsModuleService from "./modules/subscriptions/service";
import { SUPPLY_MODULE } from "./modules/supply";
import type SupplyModuleService from "./modules/supply/service";
import { SignIn } from "./services/accounts/sign-in";
import { AffiliateDesk } from "./services/affiliates/affiliate-desk";
import { AffiliatePortal } from "./services/affiliates/affiliate-portal";
import { type OperatorAlert, OperatorAlerts } from "./services/alerts/operator-alerts";
import { EventDispatcher } from "./services/events/event-dispatcher";
import { StorefrontCache } from "./services/store/storefront-cache";
import { EventPublisher } from "./services/events/event-publisher";
import type { ConsentChecker } from "./services/events/ports";
import { SinkRegistry } from "./services/events/sink-registry";
import { LifecycleScheduler } from "./services/lifecycle/lifecycle-scheduler";
import { MarketingProfiles } from "./services/marketing/marketing-profiles";
import { JourneyLinks } from "./services/marketing/journey-links";
import { Emails } from "./services/notifications/emails";
import { OrderEmailDetails } from "./services/notifications/order-email-details";
import { OrderChanges } from "./services/orders/order-changes";
import { SignedLinks } from "./services/orders/order-links";
import { OrderLock } from "./services/orders/order-lock";
import { OrderLifecycle } from "./services/orders/order-lifecycle";
import { OrderStatusService } from "./services/orders/order-status";
import { Withdrawals } from "./services/orders/withdrawals";
import { AccountCarts } from "./services/payments/account-carts";
import { CardPayments } from "./services/payments/card-payments";
import { OneClickBuy } from "./services/payments/one-click";
import { SavedCards } from "./services/payments/saved-cards";
import { AffiliatePayouts } from "./services/payouts/affiliate-payouts";
import { createPayoutGateways } from "./services/payouts/gateways";
import { SubscriptionNotices } from "./services/subscriptions/subscription-notices";
import { SubscriptionRenewals } from "./services/subscriptions/subscription-renewals";
import { Subscriptions } from "./services/subscriptions/subscriptions";
import { DataRetention } from "./services/privacy/data-retention";
import { OrderRetention } from "./services/privacy/order-retention";
import { PrivacyService } from "./services/privacy/privacy-service";
import { CartCodes } from "./services/promotions/cart-codes";
import { CouponIssuer } from "./services/promotions/coupon-issuer";
import { UnitEconomics } from "./services/reporting/unit-economics";
import { ReviewDesk } from "./services/reviews/review-desk";
import { ContactDirectory } from "./services/store/contact-directory";
import { FulfillmentMirror } from "./services/store/fulfillment-mirror";
import { OrderReader } from "./services/store/order-reader";
import { PriceHistory } from "./services/store/price-history";
import { CatalogSync } from "./services/supply/catalog-sync";
import { SupplierGatewayRegistry } from "./services/supply/gateway-registry";
import { OrderRouting } from "./services/supply/order-routing";
import { OrderStatusSync } from "./services/supply/order-status-sync";
import { ShippingQuoteService } from "./services/supply/shipping-quotes";
import { SupplierProducts } from "./services/supply/supplier-products";
import { SupplierSync } from "./services/supply/supplier-sync";
import { WebhookEndpoints } from "./services/webhooks/webhook-endpoints";

export const PLUGIN_NAME = "@modulerjs/medusa-plugin";

type Env = Readonly<Record<string, string | undefined>>;

/** Options of the plugin in the store's `medusa-config`. */
export interface ModulerPluginOptions {
  config: StoreConfig;
  /** Supplier adapters installed by the store, by adapter key. */
  supplierAdapters?: Readonly<Record<string, SupplierGatewayFactory>>;
  /** Email, marketing, analytics and payment adapters installed by the store. */
  integrations?: IntegrationAdapters;
}

/** Every service of the application, built once from the store config. */
export type Runtime = ReturnType<typeof buildRuntime>;

const runtimes = new WeakMap<object, Runtime>();

/**
 * Get the services of the running application.
 *
 * @param container Medusa's container, or a scope of it.
 * @returns The services.
 * @throws {Error} If the plugin has no store config.
 */
export function getRuntime(container: MedusaContainer): Runtime {
  const configModule = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE);
  const known = runtimes.get(configModule);
  if (known) return known;
  const plugin = (configModule.plugins ?? []).find(
    (entry) => typeof entry !== "string" && entry.resolve === PLUGIN_NAME,
  );
  const options = typeof plugin === "object" ? (plugin.options as unknown) : undefined;
  const { config, supplierAdapters, integrations } = (options ??
    {}) as Partial<ModulerPluginOptions>;
  if (!config) throw new Error(`${PLUGIN_NAME}: the plugin options need the store config`);
  // The services outlive the request that first asks for them, so they get the root container.
  const runtime = buildRuntime(
    rootContainer,
    { config, supplierAdapters, integrations },
    process.env,
  );
  runtimes.set(configModule, runtime);
  return runtime;
}

/**
 * Build the services and connect them to each other.
 *
 * @param container Medusa's root container.
 * @param options The store config and the adapters it installs.
 * @param env Where secrets are read.
 * @returns The services.
 */
function buildRuntime(
  container: MedusaContainer,
  { config, supplierAdapters = {}, integrations }: ModulerPluginOptions,
  env: Env,
) {
  const signingSecret = env.MODULER_SIGNING_SECRET!;
  const encryptionKey = env.MODULER_ENCRYPTION_KEY!;
  const { adapterKey } = config.supplier;

  const supply = container.resolve<SupplyModuleService>(SUPPLY_MODULE);
  const eventStore = container.resolve<EventsModuleService>(EVENTS_MODULE);
  const affiliates = container.resolve<AffiliatesModuleService>(AFFILIATES_MODULE);
  const customerOrders = container.resolve<CustomerOrdersModuleService>(CUSTOMER_ORDERS_MODULE);
  const subscriptionStore = container.resolve<SubscriptionsModuleService>(SUBSCRIPTIONS_MODULE);
  const reviews = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
  const productInfo = container.resolve<ProductInfoModuleService>(PRODUCT_INFO_MODULE);
  const reporting = container.resolve<ReportingModuleService>(REPORTING_MODULE);
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);

  const orders = new OrderReader(container);
  const contacts = new ContactDirectory(container);
  const emails = new Emails(container);
  const links = new SignedLinks(config, signingSecret);
  const mirror = new FulfillmentMirror(container);
  const alerts = new OperatorAlerts(
    logger,
    [
      async (alert) => {
        await container.resolve(Modules.NOTIFICATION).createNotifications({
          to: "",
          channel: "feed",
          template: "admin-ui",
          idempotency_key: `feed:${dailyKey(alert)}`,
          data: { ...alert },
        });
      },
      (alert) =>
        emails.send({
          template: "operator_alert",
          to: config.identity.supportEmail,
          locale: config.defaultLocale,
          idempotencyKey: dailyKey(alert),
          data: { ...alert },
        }),
    ],
    config.defaultLocale,
  );

  const lock = new OrderLock(container);
  const consent: ConsentChecker = {
    allows: (subject, purpose) => eventStore.allows(subject, purpose, config.consent.validDays),
  };

  const context = { config, env };
  const marketing = createMarketing(context, integrations);
  const journeyLinks = new JourneyLinks(links, reviews, config);
  const orderEmails = new OrderEmailDetails(container, supply, customerOrders, orders);
  const sinks = new SinkRegistry(
    {
      email: new OrderEmailSink(emails, orders, links, config, orderEmails),
      ...(marketing && {
        marketing: new MarketingSink(marketing, contacts, (event, locale) =>
          journeyLinks.forEvent(event, locale),
        ),
      }),
      ...createEventSinks({ ...context, contacts }, integrations),
    },
    consent,
    contacts,
    encryptionKey,
  );
  const events = new EventPublisher(eventStore, sinks);
  const dispatcher = new EventDispatcher(
    eventStore,
    sinks,
    alerts,
    config.security.webhookMaxFailures,
  );

  const gateways = new SupplierGatewayRegistry(supplierAdapters, { config, env });
  const quotes = new ShippingQuoteService(supply, config.shipping);
  const supplierSync = new SupplierSync(supply, gateways, alerts, config);
  const shared = { supply, gateways, orders, events, alerts, adapterKey, lock };
  const routing = new OrderRouting({ ...shared, quotes, settings: config.supplier });
  const lifecycle = new OrderLifecycle({
    container,
    orders,
    events,
    affiliates,
    routing,
    alerts,
    lock,
    supply,
  });
  const status = new OrderStatusSync({
    ...shared,
    onStage: async (orderId, stage, occurredAt) => {
      if (stage !== "DELIVERED") return;
      const approveAfter = new Date(occurredAt);
      approveAfter.setUTCDate(approveAfter.getUTCDate() + config.returns.windowDays);
      await affiliates.scheduleApproval(orderId, approveAfter);
    },
    afterStage: async (orderId, stage) => {
      if (stage === "SHIPPED") await mirror.ship(orderId);
      if (stage === "DELIVERED") await mirror.deliver(orderId);
    },
  });

  const changes = new OrderChanges({
    container,
    supply,
    affiliates,
    gateways,
    orders,
    events,
    alerts,
    lock,
    adapterKey,
  });
  const orderStatus = new OrderStatusService(supply, orders, links, config.returns);
  const withdrawals = new Withdrawals({
    statements: customerOrders,
    orders,
    changes,
    status: orderStatus,
    links,
    events,
    alerts,
    logger,
  });
  const profiles = new MarketingProfiles(container, marketing, events);
  const coupons = new CouponIssuer(container, affiliates);
  const economics = new UnitEconomics({ container, config, supply, quotes, orders, reporting });
  const cards = new SavedCards(container);
  const payments = new CardPayments(container);
  const accountCarts = new AccountCarts(container, config);
  const notices = new SubscriptionNotices(container, emails, links, config);
  const subscriptions = new Subscriptions({
    container,
    store: subscriptionStore,
    supply,
    quotes,
    cards,
    events,
    notices,
    config,
  });
  const payoutGateways = createPayoutGateways(config, env);
  const catalogSync = new CatalogSync({
    container,
    sync: supplierSync,
    economics,
    alerts,
    settings: config.economics,
  });
  const reviewDesk = new ReviewDesk(container, reviews, orders);
  const privacy = new PrivacyService({
    container,
    events: eventStore,
    customerOrders,
    subscriptionStore,
    reviews,
    reviewDesk,
    affiliates,
    marketing,
    emails,
    cards,
    links,
    alerts,
    config,
    signingSecret,
  });
  const retention = new DataRetention({
    container,
    events: eventStore,
    reviews,
    affiliates,
    emails,
    orders: new OrderRetention({
      container,
      supply,
      customerOrders,
      subscriptionStore,
      reviews,
      reviewDesk,
      affiliates,
      logger,
      settings: config.retention.orders,
    }),
    settings: config.retention,
  });

  return {
    config,
    logger,
    storefrontCache: new StorefrontCache(
      env.STOREFRONT_URL ?? links.storeUrl,
      env.STOREFRONT_REVALIDATE_SECRET,
      logger,
    ),
    productInfo,
    reviews,
    reviewDesk,
    signIn: new SignIn({ container, affiliates, events: eventStore, emails, links, config }),
    cards,
    oneClick: new OneClickBuy(container, accountCarts, cards, payments),
    subscriptions,
    renewals: new SubscriptionRenewals({
      container,
      store: subscriptionStore,
      subscriptions,
      notices,
      carts: accountCarts,
      payments,
      cards,
      events,
      alerts,
      logger,
      config,
    }),
    payoutGateways,
    payouts: new AffiliatePayouts({
      affiliates,
      gateways: payoutGateways,
      emails,
      alerts,
      links,
      logger,
      config,
    }),
    portal: new AffiliatePortal(container, affiliates, links, [...payoutGateways.keys()]),
    changes,
    orderStatus,
    withdrawals,
    privacy,
    retention,
    consent,
    profiles,
    reporting,
    economics,
    catalogSync,
    supplierProducts: new SupplierProducts(container, supply, supplierSync, catalogSync),
    affiliateDesk: new AffiliateDesk(container, affiliates, config.affiliates),
    priceHistory: new PriceHistory(container, productInfo, config),
    webhookEndpoints: new WebhookEndpoints(eventStore, sinks, encryptionKey),
    scheduler: new LifecycleScheduler({
      container,
      events,
      store: eventStore,
      consent,
      supply,
      alerts,
      contacts,
      coupons,
      orders,
      marketing,
      profiles,
      config,
    }),
    cartCodes: new CartCodes(container, affiliates, config.promotions),
    coupons,
    supply,
    eventStore,
    affiliates,
    customerOrders,
    subscriptionStore,
    orders,
    contacts,
    emails,
    links,
    alerts,
    marketing,
    sinks,
    events,
    dispatcher,
    gateways,
    quotes,
    supplierSync,
    routing,
    lifecycle,
    status,
    mirror,
    encryptionKey,
  };
}

/** @param alert An alert. @returns A key that repeats it at most once a day. */
function dailyKey({ title, description }: OperatorAlert): string {
  return `alert:${title}:${description}:${new Date().toISOString().slice(0, 10)}`;
}
