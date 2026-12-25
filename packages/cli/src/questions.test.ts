import { describe, expect, it } from "vitest";
import { EnvFile } from "./env-file.js";
import { EnvironmentPrompter } from "./prompter.js";
import { Questions } from "./questions.js";

/** Answer from variables, in a store whose `.env` holds a text. */
function ask(answers: Record<string, string>, text = "") {
  const env = new EnvFile(text);
  return { env, questions: new Questions(env, new EnvironmentPrompter(answers)) };
}

describe("Questions", () => {
  it("asks for the password only when the SMTP server has a user", async () => {
    const smtp = {
      STORE_EMAIL_ADAPTER_KEY: "smtp",
      STORE_EMAIL_FROM_ADDRESS: "orders@example.com",
      STORE_EMAIL_SMTP_HOST: "smtp.example.com",
    };
    const { env, questions } = ask(smtp);
    await questions.email();
    expect(env.get("STORE_EMAIL_SMTP_PORT")).toBe("587");
    await expect(
      ask({ ...smtp, STORE_EMAIL_SMTP_USER: "store" }).questions.email(),
    ).rejects.toThrow("SMTP_PASSWORD");
  });

  it("asks for what each analytics tool needs, and keeps those of the store", async () => {
    const { env, questions } = ask(
      {
        STORE_ANALYTICS_UMAMI_WEBSITE_ID: "site",
        STORE_ANALYTICS_META_PIXEL_ID: "42",
        META_CAPI_ACCESS_TOKEN: "token",
      },
      "STATS_ADDRESS=stats.example.com\nSTORE_ANALYTICS_ADAPTER_KEYS=umami,own,meta\n",
    );
    await questions.analytics();
    expect(env.get("STORE_ANALYTICS_ADAPTER_KEYS")).toBe("umami,meta,own");
    expect(env.get("STORE_ANALYTICS_UMAMI_SCRIPT_URL")).toBe("https://stats.example.com/script.js");
  });

  it("empties a setting with a word, and the profiles of Compose without", async () => {
    const { env, questions } = ask({}, "STORE_ADDRESS=shop.example.com\n");
    await questions.analytics();
    await questions.tools();
    expect(env.toString()).toContain("STORE_ANALYTICS_ADAPTER_KEYS=none\n");
    expect(env.toString()).toContain("COMPOSE_PROFILES=\n");
  });

  it("asks for the keys and webhooks of the payments, or takes test orders", async () => {
    const { env, questions } = ask({});
    await questions.payments();
    expect(env.get("STORE_PAYMENTS_PROVIDERS")).toBe("system");
    const live = { STORE_PAYMENTS_PROVIDERS: "stripe", STORE_PAYMENTS_STRIPE_PUBLISHABLE_KEY: "x" };
    await expect(ask(live).questions.payments()).rejects.toThrow("It starts with pk_");
  });

  it("refuses an option that does not exist", async () => {
    const { questions } = ask({ STORE_MARKETING_ADAPTER_KEY: "own" });
    await expect(questions.marketing()).rejects.toThrow("to: none, dittofeed");
  });
});
