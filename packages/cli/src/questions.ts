import { randomUUID } from "node:crypto";
import type { EnvFile } from "./env-file.js";
import { listOf, type Prompter, type TextQuestion } from "./prompter.js";

const isHost = (text: string) =>
  /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(text) ? undefined : "Write a host name, without https://.";
const isEmail = (text: string) =>
  /^[^\s@]+@[^\s@]+$/.test(text) ? undefined : "Write an email address.";
const isCountry = (text: string) =>
  /^[a-z]{2}$/.test(text) ? undefined : "Write the two letters of a country, such as fr.";
const isPort = (text: string) => (/^\d{2,5}$/.test(text) ? undefined : "Write a port number.");
const startsWith = (prefix: string) => (text: string) =>
  text.startsWith(prefix) ? undefined : `It starts with ${prefix}.`;

type Field = Omit<TextQuestion, "name" | "current"> & { fallback?: string };

/** Asks about a store, and writes in its `.env` what belongs to the server. */
export class Questions {
  /** @param env The file to fill in. @param prompter Who answers. */
  constructor(
    private readonly env: EnvFile,
    private readonly prompter: Prompter,
  ) {}

  /**
   * Ask for the name, the contact and the company, which the legal pages show. They are settings
   * of the database, so they are asked once, before it is filled: the admin changes them after.
   *
   * @returns The answers, by setting.
   */
  async identity(): Promise<Record<string, string>> {
    const ask = (name: string, label: string, check?: TextQuestion["check"]) =>
      this.prompter.text({ name, label, ...(check && { check }) });
    return {
      "identity.name": await ask("MODULER_STORE_NAME", "Name of the store"),
      "identity.supportEmail": await ask(
        "MODULER_SUPPORT_EMAIL",
        "Email customers write to",
        isEmail,
      ),
      "identity.legalEntity.name": await ask("MODULER_COMPANY_NAME", "Company"),
      "identity.legalEntity.address": await ask(
        "MODULER_COMPANY_ADDRESS",
        "Address of the company",
      ),
      "identity.legalEntity.country": await ask(
        "MODULER_COMPANY_COUNTRY",
        "Country of the company",
        isCountry,
      ),
    };
  }

  /** The host names, for which Caddy gets the certificates. */
  async addresses(): Promise<void> {
    const domain = await this.#text("STORE_ADDRESS", {
      label: "Domain of the store",
      check: isHost,
    });
    await this.#address("ADMIN_ADDRESS", "Domain of the admin", `admin.${domain}`);
  }

  /** Where the store keeps its data. */
  async database(): Promise<void> {
    await this.#text("EXTERNAL_DATABASE_URL", {
      label: "Address of another PostgreSQL server (empty: one in Docker, on this server)",
      isSecret: true,
      isOptional: true,
      check: startsWith("postgres"),
    });
  }

  /** Who sends the emails customers wait for. */
  async email(): Promise<void> {
    const service = await this.#choice(
      "STORE_EMAIL_ADAPTER_KEY",
      "Emails about orders and accounts",
      {
        none: "None yet: customers get no confirmation and cannot sign in",
        smtp: "SMTP: any email provider",
        dittofeed: "Dittofeed: written in its editor, once it runs",
      },
    );
    if (service === "none") return;
    await this.#text("STORE_EMAIL_FROM_ADDRESS", { label: "Address that sends", check: isEmail });
    if (service === "dittofeed") return this.#dittofeed("EMAIL");
    await this.#text("STORE_EMAIL_SMTP_HOST", { label: "SMTP server", check: isHost });
    await this.#text("STORE_EMAIL_SMTP_PORT", { label: "Port", check: isPort, fallback: "587" });
    const user = await this.#text("STORE_EMAIL_SMTP_USER", { label: "User", isOptional: true });
    if (user) await this.#text("SMTP_PASSWORD", { label: "Password", isSecret: true });
  }

  /** Who runs the campaigns. */
  async marketing(): Promise<void> {
    const service = await this.#choice("STORE_MARKETING_ADAPTER_KEY", "Campaigns", {
      none: "None",
      dittofeed: "Dittofeed, once it runs",
    });
    if (service !== "dittofeed") return;
    await this.#dittofeed("MARKETING");
    await this.#text("STORE_MARKETING_DITTOFEED_MARKETING_GROUP_ID", {
      label: "Identifier of the marketing group",
      fallback: randomUUID(),
    });
  }

  /** What measures the visits and the advertising. */
  async analytics(): Promise<void> {
    const tools = await this.#choices("STORE_ANALYTICS_ADAPTER_KEYS", "Analytics and advertising", {
      umami: "Umami: visits, funnel and revenue, without cookies",
      meta: "Meta: Pixel and Conversions API",
      googleTag: "Google Ads: conversions and remarketing",
    });
    if (tools.includes("umami")) {
      const address = this.env.get("STATS_ADDRESS") ?? "stats.localhost";
      await this.#text("STORE_ANALYTICS_UMAMI_SCRIPT_URL", {
        label: "Address of Umami's script",
        fallback: `https://${address}/script.js`,
        check: startsWith("https://"),
      });
      await this.#text("STORE_ANALYTICS_UMAMI_WEBSITE_ID", { label: "Website id, shown by Umami" });
    }
    if (tools.includes("meta")) {
      await this.#text("STORE_ANALYTICS_META_PIXEL_ID", { label: "Number of Meta's Pixel" });
      await this.#text("META_CAPI_ACCESS_TOKEN", {
        label: "Access token of Meta's Conversions API",
        isSecret: true,
      });
    }
    if (tools.includes("googleTag")) {
      await this.#text("STORE_ANALYTICS_GOOGLE_TAG_TAG_ID", {
        label: "Google Ads tag",
        check: startsWith("AW-"),
      });
      await this.#text("STORE_ANALYTICS_GOOGLE_TAG_PURCHASE_LABEL", {
        label: "Label of the purchase conversion",
        isOptional: true,
      });
    }
  }

  /** How customers pay. */
  async payments(): Promise<void> {
    const providers = await this.#choices(
      "STORE_PAYMENTS_PROVIDERS",
      "Payments",
      {
        system: "Test orders, without money",
        stripe: "Stripe: cards, wallets, local methods",
        paypal: "PayPal",
      },
      "system",
    );
    const admin = this.env.get("ADMIN_ADDRESS");
    if (providers.includes("stripe")) {
      await this.#text("STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY", {
        label: "Stripe, publishable key",
        check: startsWith("pk_"),
      });
      await this.#text("STRIPE_API_KEY", { label: "Stripe, secret key", isSecret: true });
      await this.#text("STRIPE_WEBHOOK_SECRET", {
        label: `Stripe, secret of the webhook to https://${admin}/hooks/payment/stripe_stripe`,
        isSecret: true,
        check: startsWith("whsec_"),
      });
    }
    if (providers.includes("paypal")) {
      await this.#choice("STORE_PAYMENTS_PAYPAL_ENVIRONMENT", "PayPal, account", {
        sandbox: "Test",
        live: "Real money",
      });
      await this.#text("STORE_PAYMENTS_PAYPAL_CLIENT_ID", { label: "PayPal, client id" });
      await this.#text("PAYPAL_CLIENT_SECRET", { label: "PayPal, client secret", isSecret: true });
      await this.#text("PAYPAL_WEBHOOK_ID", {
        label: `PayPal, id of the webhook to https://${admin}/hooks/payment/paypal_paypal`,
      });
    }
  }

  /** What runs next to the store. */
  async tools(): Promise<void> {
    const tools = await this.#choices("COMPOSE_PROFILES", "Tools that run next to the store", {
      analytics: "Umami",
      marketing: "Dittofeed",
      monitoring: "Uptime checks, with alerts by email",
      backup: "Backups every night, encrypted, off this server",
    });
    const domain = this.env.get("STORE_ADDRESS")!;
    if (tools.includes("analytics")) {
      await this.#address("STATS_ADDRESS", "Domain of Umami", `stats.${domain}`);
    }
    if (tools.includes("marketing")) {
      await this.#address("MARKETING_ADDRESS", "Domain of Dittofeed", `marketing.${domain}`);
    }
    if (tools.includes("monitoring")) {
      await this.#text("ALERT_TO", { label: "Who receives the alerts", check: isEmail });
    }
    if (tools.includes("backup")) {
      await this.#text("RESTIC_REPOSITORY", {
        label: "Where the backups go, such as s3:https://s3.example.com/bucket",
      });
      await this.#text("RESTIC_S3_ACCESS_KEY_ID", { label: "Access key", isOptional: true });
      await this.#text("RESTIC_S3_SECRET_ACCESS_KEY", {
        label: "Secret key",
        isSecret: true,
        isOptional: true,
      });
    }
  }

  /** Any other variable, such as the setting of an integration the store added. */
  async other(): Promise<void> {
    const name = await this.prompter.text({
      name: "MODULER_VARIABLE",
      label: "Name of the variable (see .env.example)",
      check: (text) =>
        this.env.names().has(text) ? undefined : "This store has no such variable.",
    });
    // It may be a secret, so its value is not shown.
    await this.#text(name, { label: "Value", isSecret: true, isOptional: true });
  }

  /** What Dittofeed shows once it runs. */
  async #dittofeed(family: "EMAIL" | "MARKETING"): Promise<void> {
    await this.#text(`STORE_${family}_DITTOFEED_URL`, {
      label: "Address of Dittofeed",
      fallback: "http://dittofeed:3000",
      check: startsWith("http"),
    });
    await this.#text(`STORE_${family}_DITTOFEED_WORKSPACE_ID`, {
      label: "Dittofeed, workspace id",
    });
    await this.#text("DITTOFEED_WRITE_KEY", {
      label: 'Dittofeed, write key, with its "Basic "',
      isSecret: true,
      check: startsWith("Basic "),
    });
    await this.#text("DITTOFEED_ADMIN_KEY", { label: "Dittofeed, admin key", isSecret: true });
  }

  /** Ask for a host name; the samples of `.env.example` are not a choice of the operator. */
  async #address(name: string, label: string, fallback: string): Promise<void> {
    const current = this.env.get(name);
    const isSample = current?.endsWith(".localhost") && !fallback.endsWith(".localhost");
    await this.#text(name, { label, check: isHost, fallback }, isSample ? fallback : current);
  }

  async #text(
    name: string,
    { fallback, ...field }: Field,
    current = this.env.get(name),
  ): Promise<string> {
    const answer = await this.prompter.text({ name, current: current ?? fallback, ...field });
    if (answer !== (this.env.get(name) ?? "")) this.env.set(name, answer);
    return answer;
  }

  async #choice(name: string, label: string, options: Record<string, string>): Promise<string> {
    const current = this.env.get(name) ?? Object.keys(options)[0]!;
    const answer = await this.prompter.choice({ name, label, options, current });
    this.env.set(name, answer);
    return answer;
  }

  /** Choose several of the options; the names Moduler does not know are kept. */
  async #choices(
    name: string,
    label: string,
    options: Record<string, string>,
    fallback?: string,
  ): Promise<string[]> {
    const current = this.env.get(name) ?? fallback;
    const others = listOf(current).filter((key) => !Object.hasOwn(options, key));
    const known = listOf(current).filter((key) => Object.hasOwn(options, key));
    const answer = await this.prompter.choices({ name, label, options, current: known.join(",") });
    const all = [...answer, ...others];
    // An empty list of profiles is empty; a setting needs a word for it.
    this.env.set(name, all.join(",") || (name.startsWith("STORE_") ? "none" : ""));
    return all;
  }
}
