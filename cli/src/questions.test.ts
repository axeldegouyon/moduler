import { describe, expect, it } from "vitest";
import { EnvFile } from "./env-file.ts";
import { EnvironmentPrompter } from "./prompter.ts";
import { missingIdentity, Questions } from "./questions.ts";

/** Answer from variables, in a store whose `.env` holds a text. */
function ask(answers: Record<string, string>, text = "") {
  const env = new EnvFile(text);
  return { env, questions: new Questions(env, new EnvironmentPrompter(answers)) };
}

describe("Questions", () => {
  it("asks who sends the alerts, and for a password only when the server has a user", async () => {
    const monitoring = {
      COMPOSE_PROFILES: "monitoring",
      ALERT_TO: "operator@example.com",
      ALERT_FROM: "alerts@example.com",
      ALERT_SMTP_HOST: "smtp.example.com",
    };
    const text = "STORE_ADDRESS=shop.example.com\n";
    const { env, questions } = ask(monitoring, text);
    await questions.tools();
    expect(env.get("ALERT_SMTP_PORT")).toBe("587");
    const withUser = ask({ ...monitoring, ALERT_SMTP_USER: "store" }, text);
    await expect(withUser.questions.tools()).rejects.toThrow("ALERT_SMTP_PASSWORD");
  });

  it("keeps the profiles that the store added, and empties the others", async () => {
    const shop = "STORE_ADDRESS=shop.example.com\n";
    const { env, questions } = ask({}, `${shop}COMPOSE_PROFILES=own\n`);
    await questions.tools();
    expect(env.get("COMPOSE_PROFILES")).toBe("own");
    const none = ask({}, shop);
    await none.questions.tools();
    expect(none.env.toString()).toContain("COMPOSE_PROFILES=\n");
  });

  it("asks which CDN Caddy trusts, and refuses one it does not know", async () => {
    const { env, questions } = ask({});
    await questions.cdn();
    expect(env.get("CDN")).toBe("none");
    await expect(ask({ CDN: "own" }).questions.cdn()).rejects.toThrow("to: none, cloudflare");
  });

  it("keeps what a new store starts with, and names what is missing", async () => {
    const answers = {
      MODULER_STORE_NAME: "Harbour",
      MODULER_SUPPORT_EMAIL: "help@example.com",
      MODULER_COMPANY_ADDRESS: "1 Rue Haute",
      MODULER_COMPANY_COUNTRY: "fr",
    };
    const { env, questions } = ask(answers);
    await questions.identity();
    expect(env.get("MODULER_LANGUAGE")).toBe("en");
    expect(env.get("MODULER_COMPANY_ADDRESS")).toBe("1 Rue Haute");
    expect(missingIdentity(env)).toEqual(["MODULER_COMPANY_NAME"]);
    const french = ask({ ...answers, MODULER_LANGUAGE: "French" });
    await expect(french.questions.identity()).rejects.toThrow("MODULER_LANGUAGE");
  });
});
