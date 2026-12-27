import type { EnvFile } from "./env-file.ts";
import { listOf, type Prompter, type TextQuestion } from "./prompter.ts";

const isHost = (text: string) =>
  /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(text) ? undefined : "Write a host name, without https://.";
const isEmail = (text: string) =>
  /^[^\s@]+@[^\s@]+$/.test(text) ? undefined : "Write an email address.";
const isCountry = (text: string) =>
  /^[a-z]{2}$/.test(text) ? undefined : "Write the two letters of a country, such as fr.";
const isPort = (text: string) => (/^\d{2,5}$/.test(text) ? undefined : "Write a port number.");
const isLanguage = (text: string) =>
  /^[a-z]{2}(-[A-Z]{2})?$/.test(text) ? undefined : "Write a language, such as en or fr-BE.";

/** @param address The address of a database. @returns Why a container cannot use it, if so. */
export function databaseProblem(address: string): string | undefined {
  if (!/^postgres(ql)?:/.test(address) || !URL.canParse(address)) {
    return "It is like postgres://user:password@db.example.com:5432/store.";
  }
  // The brackets are those of an IPv6 address.
  if (!/^(localhost|127\..*|\[::1\])$/.test(new URL(address).hostname)) return undefined;
  return "A container cannot reach localhost: write the name of the server, or leave it empty for the PostgreSQL of Docker.";
}

/** What a new store starts with, in its database. The admin changes all of it after. */
export interface FirstAnswers {
  settings: Record<string, string>;
  setup: { defaultLocale: string };
}

type Field = Omit<TextQuestion, "name" | "current"> & { fallback?: string };

/** Asks about a store, and writes in its `.env` what belongs to the server. */
export class Questions {
  readonly #env: EnvFile;
  readonly #prompter: Prompter;

  /** @param env The file to fill in. @param prompter Who answers. */
  constructor(env: EnvFile, prompter: Prompter) {
    this.#env = env;
    this.#prompter = prompter;
  }

  /**
   * Ask for the main language, the name, the contact and the company, which the legal pages show.
   * They go to the database, so they are asked once, before it is filled.
   *
   * @returns The answers.
   */
  async identity(): Promise<FirstAnswers> {
    const ask = (name: string, label: string, check?: TextQuestion["check"]) =>
      this.#prompter.text({ name, label, ...(check && { check }) });
    const defaultLocale = await this.#prompter.text({
      name: "MODULER_LANGUAGE",
      label: "Main language of the store",
      current: "en",
      check: isLanguage,
    });
    const settings = {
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
    return { settings, setup: { defaultLocale } };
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
    await this.#text("DATABASE_URL", {
      label: "Address of your own PostgreSQL server (empty: one in Docker, on this server)",
      isSecret: true,
      isOptional: true,
      check: databaseProblem,
    });
  }

  /** What runs next to the store. */
  async tools(): Promise<void> {
    const tools = await this.#choices("COMPOSE_PROFILES", "Tools that run next to the store", {
      monitoring: "Uptime checks, with alerts by email",
      backup: "Backups every night, encrypted, off this server",
    });
    if (tools.includes("monitoring")) {
      await this.#alerts();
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

  /**
   * Which CDN is in front of the store, for those whose domain goes through one: Caddy then trusts
   * it for the addresses of the visitors. Its account is in the admin, with the other modules.
   */
  async cdn(): Promise<void> {
    await this.#choice("CDN", "CDN, in front of the store", {
      none: "None: visitors reach this server",
      cloudflare: "Cloudflare",
      fastly: "Fastly",
      cloudfront: "Amazon CloudFront",
    });
  }

  /**
   * Who receives the alerts, and through which server. They have an account of their own, because
   * they must leave when the store, which knows the account of its emails, does not answer.
   */
  async #alerts(): Promise<void> {
    await this.#text("ALERT_TO", { label: "Who receives the alerts", check: isEmail });
    await this.#text("ALERT_FROM", { label: "Address that sends them", check: isEmail });
    await this.#text("ALERT_SMTP_HOST", { label: "SMTP server of the alerts", check: isHost });
    await this.#text("ALERT_SMTP_PORT", { label: "Port", check: isPort, fallback: "587" });
    const user = await this.#text("ALERT_SMTP_USER", { label: "User", isOptional: true });
    if (user) await this.#text("ALERT_SMTP_PASSWORD", { label: "Password", isSecret: true });
  }

  /** Any other variable of the store. */
  async other(): Promise<void> {
    const name = await this.#prompter.text({
      name: "MODULER_VARIABLE",
      label: "Name of the variable (see .env.example)",
      check: (text) =>
        this.#env.names().has(text) ? undefined : "This store has no such variable.",
    });
    // It may be a secret, so its value is not shown.
    await this.#text(name, { label: "Value", isSecret: true, isOptional: true });
  }

  /** Ask for a host name; the samples of `.env.example` are not a choice of the operator. */
  async #address(name: string, label: string, fallback: string): Promise<void> {
    const current = this.#env.get(name);
    const isSample = current?.endsWith(".localhost") && !fallback.endsWith(".localhost");
    await this.#text(name, { label, check: isHost, fallback }, isSample ? fallback : current);
  }

  async #text(
    name: string,
    { fallback, ...field }: Field,
    current = this.#env.get(name),
  ): Promise<string> {
    const answer = await this.#prompter.text({ name, current: current ?? fallback, ...field });
    if (answer !== (this.#env.get(name) ?? "")) this.#env.set(name, answer);
    return answer;
  }

  async #choice(name: string, label: string, options: Record<string, string>): Promise<string> {
    const current = this.#env.get(name) ?? Object.keys(options)[0]!;
    const answer = await this.#prompter.choice({ name, label, options, current });
    this.#env.set(name, answer);
    return answer;
  }

  /** Choose several of the options; the names Moduler does not know are kept. */
  async #choices(name: string, label: string, options: Record<string, string>): Promise<string[]> {
    const current = listOf(this.#env.get(name));
    const others = current.filter((key) => !Object.hasOwn(options, key));
    const known = current.filter((key) => Object.hasOwn(options, key));
    const answer = await this.#prompter.choices({ name, label, options, current: known.join(",") });
    const all = [...answer, ...others];
    this.#env.set(name, all.join(","));
    return all;
  }
}
