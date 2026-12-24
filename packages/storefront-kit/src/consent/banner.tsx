"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useStore } from "../client/store.js";
import type { ConsentChoice } from "./choice.js";
import { consent } from "./manager.js";

const none = () => null;
const no = () => false;

/** @returns The visitor's choice, or null while there is none. */
export function useConsent(): ConsentChoice | null {
  return useSyncExternalStore(consent.subscribe, consent.get, none);
}

/**
 * Asks for a choice. Refusing is as visible and as quick as accepting, and nothing is
 * ticked in advance.
 *
 * @param props The path of the cookie policy.
 */
export function ConsentBanner({ policyPath }: { policyPath: string }) {
  const { t, href, policyVersion, config } = useStore();
  const choice = useConsent();
  const isAsking = useSyncExternalStore(consent.subscribe, consent.isAsking, no);
  const [isMounted, setMounted] = useState(false);
  const [isDetailed, setDetailed] = useState(false);
  const [purposes, setPurposes] = useState({ analytics: false, marketing: false });
  // The server cannot know the choice of a static page's visitor.
  useEffect(() => setMounted(true), []);
  if (!isMounted || (choice && !isAsking)) return null;
  const save = (analytics: boolean, marketing: boolean) =>
    consent.save({ analytics, marketing }, policyVersion, config.consentDays);
  return (
    <section className="mk-consent" aria-label={t("consent.title")}>
      <p>
        {t("consent.text")} <Link href={href(policyPath)}>{t("consent.policy")}</Link>
      </p>
      {isDetailed && (
        <div className="mk-consent-details">
          {(["analytics", "marketing"] as const).map((purpose) => (
            <label key={purpose}>
              <input
                type="checkbox"
                checked={purposes[purpose]}
                onChange={(event) => setPurposes({ ...purposes, [purpose]: event.target.checked })}
              />
              {t(`consent.${purpose}`)}
            </label>
          ))}
          <button
            type="button"
            className="mk-button-secondary"
            onClick={() => save(purposes.analytics, purposes.marketing)}
          >
            {t("consent.save")}
          </button>
        </div>
      )}
      <div className="mk-consent-actions">
        <button type="button" className="mk-button" onClick={() => save(false, false)}>
          {t("consent.refuse")}
        </button>
        <button type="button" className="mk-button" onClick={() => save(true, true)}>
          {t("consent.accept")}
        </button>
        {!isDetailed && (
          <button type="button" className="mk-link" onClick={() => setDetailed(true)}>
            {t("consent.choose")}
          </button>
        )}
      </div>
    </section>
  );
}

/** Opens the choice again, from the footer of every page. */
export function ConsentSettingsButton() {
  const { t } = useStore();
  return (
    <button type="button" className="mk-link" onClick={() => consent.ask()}>
      {t("consent.settings")}
    </button>
  );
}
