import { container as rootContainer } from "@medusajs/framework";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { StoreConfig, SupplierGatewayFactory } from "@moduler/config";
import { DittofeedClient, type DittofeedOptions, DittofeedSink } from "./adapters/dittofeed";
import { PayPalClient } from "@moduler/payment-paypal";
import { PayPalPayoutsGateway } from "./adapters/paypal-payouts";
import { StripeConnectGateway } from "./adapters/stripe-connect";
import { MetaCapiSink } from "./adapters/meta-capi-sink";
import { OrderEmailSink } from "./adapters/order-email-sink";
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
import { SUPPLY_MODULE } from "./modules/supply";
import type SupplyModuleService from "./modules/supply/service";
import { SignIn } from "./services/accounts/sign-in";
import { OperatorAlerts } from "./services/alerts/operator-alerts";
import type { BuiltInSinks } from "./services/events/built-in-sinks";
import { EventDispatcher } from "./services/events/event-dispatcher";
import { StorefrontCache } from "./services/store/storefront-cache";
import type { OutboundEvent } from "./services/events/ports";
import { EventPublisher } from "./services/events/event-publisher";
import { SinkRegistry } from "./services/events/sink-registry";
import { LifecycleScheduler } from "./services/lifecycle/lifecycle-scheduler";
import { MarketingProfiles } from "./services/marketing/marketing-profiles";
import { Emails } from "./services/notifications/emails";
import { OrderChanges } from "./services/orders/order-changes";
import { SignedLinks } from "./services/orders/order-links";
import { OrderLifecycle } from "./services/orders/order-lifecycle";
import { OrderStatusService } from "./services/orders/order-status";
import { Withdrawals } from "./services/orders/withdrawals";
import { AccountCarts } from "./services/payments/account-carts";
import { CardPayments } from "./services/payments/card-payments";
import { OneClickBuy } from "./services/payments/one-click";
import { SavedCards } from "./services/payments/saved-cards";
import { AffiliateDesk } from "./services/payouts/affiliate-desk";
import { AffiliatePayouts } from "./services/payouts/affiliate-payouts";
import { AffiliatePortal } from "./services/payouts/affiliate-portal";
import type { AffiliatePayoutGateway, PayoutProvider } from "./services/payouts/ports";
import { SubscriptionNotices } from "./services/subscriptions/subscription-notices";
import { SubscriptionRenewals } from "./services/subscriptions/subscription-renewals";
import { Subscriptions } from "./services/subscriptions/subscriptions";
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

export const PLUGIN_NAME = "@moduler/medusa-plugin";

const CART_LINK_DAYS = 14;

type Env = Readonly<Record<string, string | undefined>>;

/** Options of the plugin in the store's `medusa-config`. */
export interface ModulerPluginOptions {
  config: StoreConfig;
  /** Supplier adapters installed by the store, by adapter key. */
  supplierAdapters?: Readonly<Record<string, SupplierGatewayFactory>>;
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
  const { config, supplierAdapters } = (options ?? {}) as Partial<ModulerPluginOptions>;
  if (!config) throw new Error(`${PLUGIN_NAME}: the plugin options need the store config`);
  // The services outlive the request that first asks for them, so they get the root container.
  const runtime = buildRuntime(rootContainer, config, supplierAdapters ?? {}, process.env);
  runtimes.set(configModule, runtime);
  return runtime;
}

/**
 * Get the address and keys of the store's Dittofeed.
 *
 * @param config The store config.
 * @param env The environment.
 * @returns The options, or null when the store has no Dittofeed.
 */
export function dittofeedOptions(config: StoreConfig, env: Env): DittofeedOptions | null {
  const { dittofeed } = config.analytics;
  if (!dittofeed) return null;
  return {
    url: dittofeed.url,
    workspaceId: dittofeed.workspaceId,
    marketingGroupId: dittofeed.marketingGroupId,
    writeKey: env[dittofeed.writeKeyEnv]!,
    adminKey: env[dittofeed.adminKeyEnv]!,
    storeId: config.identity.id,
    signingSecret: env.MODULER_SIGNING_SECRET!,
  };
}

/**
 * Build the services: the only place where adapters are chosen.
 *
 * @param container Medusa's root container.
 * @param config The store config.
 * @param supplierAdapters The installed supplier adapters.
 * @param env Where secrets are read.
 * @returns The services.
 */
function buildRuntime(
  container: MedusaContainer,
  config: StoreConfig,
  supplierAdapters: Readonly<Record<string, SupplierGatewayFactory>>,
  env: Env,
) {
  const signingSecret = env.MODULER_SIGNING_SECRET!;
  const encryptionKey = env.MODULER_ENCRYPTION_KEY!;
  const { adapterKey } = config.supplier;

  const supply = container.resolve<SupplyModuleService>(SUPPLY_MODULE);
  const eventStore = container.resolve<EventsModuleService>(EVENTS_MODULE);
  const affiliates = container.resolve<AffiliatesModuleService>(AFFILIATES_MODULE);
  const customerOrders = container.resolve<CustomerOrdersModuleService>(CUSTOMER_ORDERS_MODULE);
  const reviews = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
  const productInfo = container.resolve<ProductInfoModuleService>(PRODUCT_INFO_MODULE);
  const reporting = container.resolve<ReportingModuleService>(REPORTING_MODULE);
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);

  const orders = new OrderReader(container);
  const contacts = new ContactDirectory(container);
  const emails = new Emails(container);
  const links = new SignedLinks(config.identity, signingSecret);
  const mirror = new FulfillmentMirror(container);
  const alerts = new OperatorAlerts(logger, [
    async ({ title, description }) => {
      await container.resolve(Modules.NOTIFICATION).createNotifications({
        to: "",
        channel: "feed",
        template: "admin-ui",
        data: { title, description },
      });
    },
    (alert) =>
      emails.send({
        template: "operator_alert",
        to: config.identity.supportEmail,
        locale: config.defaultLocale,
        idempotencyKey: `alert:${alert.title}:${alert.description}:${new Date().toISOString().slice(0, 10)}`,
        data: { ...alert },
      }),
  ]);

  const dittofeed = dittofeedOptions(config, env);
  const marketing = dittofeed ? new DittofeedClient(dittofeed) : null;
  const builtInSinks: BuiltInSinks = {
    email: new OrderEmailSink(
      emails,
      orders,
      links,
      config,
      async (event, orderId) => {
        const [supplierOrder] = await supply.listSupplierOrders(
          { order_id: orderId },
          { relations: ["shipments"] },
        );
        return {
          trackings: (supplierOrder?.shipments ?? []).map((shipment) => ({
            carrier: shipment.carrier,
            number: shipment.tracking_number,
            url: shipment.tracking_url,
          })),
          estimated_from: supplierOrder?.estimated_delivery_from,
          estimated_to: supplierOrder?.estimated_delivery_to,
          ...(event.name === "order.withdrawn" &&
            (await describeWithdrawal(container, customerOrders, orders, event.properties))),
        };
      },
      async (event) => {
        if (event.name !== "order.withdrawn") return;
        await customerOrders.updateWithdrawalStatements({
          id: String(event.properties.withdrawal_id),
          acknowledged_at: new Date(),
        });
      },
    ),
    ...(marketing && {
      dittofeed: new DittofeedSink(marketing, contacts, (event, locale) =>
        journeyLinks(event, locale ?? config.defaultLocale, links, reviews),
      ),
    }),
    ...(config.flags.metaCapi && {
      meta: new MetaCapiSink(
        {
          pixelId: config.analytics.metaPixelId!,
          accessToken: env.META_CAPI_ACCESS_TOKEN!,
          storeUrl: links.storeUrl,
        },
        contacts,
      ),
    }),
  };
  const sinks = new SinkRegistry(builtInSinks, eventStore, contacts, encryptionKey);
  const events = new EventPublisher(eventStore, sinks);
  const dispatcher = new EventDispatcher(eventStore, sinks, alerts);

  const gateways = new SupplierGatewayRegistry(supplierAdapters, env);
  const quotes = new ShippingQuoteService(supply, config.shipping);
  const supplierSync = new SupplierSync(supply, gateways, alerts, config);
  const shared = { supply, gateways, orders, events, alerts, adapterKey };
  const routing = new OrderRouting({ ...shared, quotes });
  const lifecycle = new OrderLifecycle({
    container,
    orders,
    events,
    affiliates,
    routing,
    alerts,
  });
  const status = new OrderStatusSync({
    ...shared,
    onStage: async (orderId, stage, occurredAt) => {
      if (stage === "SHIPPED") await mirror.ship(orderId);
      if (stage !== "DELIVERED") return;
      await mirror.deliver(orderId);
      const approveAfter = new Date(occurredAt);
      approveAfter.setUTCDate(approveAfter.getUTCDate() + config.returns.windowDays);
      await affiliates.scheduleApproval(orderId, approveAfter);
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
    store: customerOrders,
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
    reviews,
    reviewDesk,
    affiliates,
    marketing,
    emails,
    cards,
    links,
    alerts,
    storeName: config.identity.name,
    signingSecret,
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
      store: customerOrders,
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

/**
 * Build the payout providers the store enabled.
 *
 * @param config The store config.
 * @param env Where secrets are read.
 * @returns The gateways, by provider.
 */
function createPayoutGateways(
  config: StoreConfig,
  env: Env,
): ReadonlyMap<PayoutProvider, AffiliatePayoutGateway> {
  const { payments, affiliates } = config;
  const gateways: AffiliatePayoutGateway[] = [];
  for (const provider of affiliates.payouts.providers) {
    if (provider === "PAYPAL" && payments.paypal) {
      const client = new PayPalClient({
        clientId: payments.paypal.clientId,
        clientSecret: env[payments.paypal.secretEnv]!,
        environment: payments.paypal.environment,
      });
      gateways.push(new PayPalPayoutsGateway(client, env.PAYPAL_PAYOUTS_WEBHOOK_ID!));
    }
    if (provider === "STRIPE" && payments.stripe) {
      gateways.push(
        new StripeConnectGateway({
          apiKey: env[payments.stripe.secretKeyEnv]!,
          webhookSecret: env.STRIPE_CONNECT_WEBHOOK_SECRET!,
        }),
      );
    }
  }
  return new Map(gateways.map((gateway) => [gateway.provider, gateway]));
}

/**
 * Build the links that marketing emails need. They are signed when the event is sent and
 * never stored with it.
 *
 * @param event The event.
 * @param locale The contact's locale.
 * @param links Signs links.
 * @param reviews Issues review links.
 * @returns The extra properties.
 */
async function journeyLinks(
  event: OutboundEvent,
  locale: string,
  links: SignedLinks,
  reviews: ReviewsModuleService,
): Promise<Record<string, string>> {
  const { cart_id, order_id } = event.properties as { cart_id?: string; order_id?: string };
  if (event.name === "cart.abandoned" && cart_id) {
    return { resume_url: links.link(locale, "cart", "cart-resume", cart_id, CART_LINK_DAYS) };
  }
  if (event.name === "review.requested" && order_id) {
    const token = await reviews.issueInvite(order_id);
    return token ? { review_url: `${links.storeUrl}/${locale}/review#token=${token}` } : {};
  }
  return {};
}

/**
 * Describe a withdrawal for its acknowledgement email.
 *
 * @param container Medusa's container.
 * @param customerOrders The withdrawal statements.
 * @param orders Reads the titles of the items.
 * @param properties The properties of the event.
 * @returns The items, the date and time it was submitted, and how to return them.
 */
async function describeWithdrawal(
  container: MedusaContainer,
  customerOrders: CustomerOrdersModuleService,
  orders: OrderReader,
  properties: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const statement = await customerOrders.retrieveWithdrawalStatement(
    String(properties.withdrawal_id),
    { relations: ["lines"] },
  );
  const order = await orders.read(statement.order_id);
  const [opened] = await container
    .resolve(Modules.ORDER)
    .listReturns({ order_id: statement.order_id } as never, {
      order: { created_at: "DESC" },
      take: 1,
    });
  return {
    return_instructions: opened?.metadata?.instructions ?? null,
    withdrawn_by: statement.customer_name,
    withdrawn_at: statement.submitted_at,
    withdrawn_items: statement.lines.map((line) => ({
      title: order?.lines.find(({ id }) => id === line.order_line_item_id)?.title ?? "",
      quantity: line.quantity,
    })),
  };
}
