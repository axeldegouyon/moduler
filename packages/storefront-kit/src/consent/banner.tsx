"use client";

import type { ConsentChoice, TrackingPurpose } from "@modulerjs/config/browser";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useStore } from "../client/store.js";
import { consent } from "./manager.js";

const none = () => null;
const no = () => false;

/** @returns The visitor's choice, or null while there is none. */
export function useConsent(): ConsentChoice | null {
  return useSyncExternalStore(consent.subscribe, consent.get, none);
}

/**
 * Asks for a choice. Refusing is as visible and as quick as accepting, and nothing is
 * ticked in advance. It asks only for what the store's tools need, and shows nothing when they
 * need nothing.
 *
 * @param props The path of the cookie policy.
 */
export function ConsentBanner({ policyPath }: { policyPath: string }) {
  const { t, href, policyVersion, config } = useStore();
  const choice = useConsent();
  const isAsking = useSyncExternalStore(consent.subscribe, consent.isAsking, no);
  const [isMounted, setMounted] = useState(false);
  const [isDetailed, setDetailed] = useState(false);
  const [chosen, setChosen] = useState<readonly TrackingPurpose[]>([]);
  const { consentPurposes: asked } = config;
  // The server cannot know the choice of a static page's visitor.
  useEffect(() => setMounted(true), []);
  if (asked.length === 0 || !isMounted || (choice && !isAsking)) return null;
  const save = (accepted: readonly TrackingPurpose[]) =>
    consent.save(accepted, policyVersion, config.consentDays);
  return (
    <section className="mk-consent" aria-label={t("consent.title")}>
      <p>
        {t("consent.text")} <Link href={href(policyPath)}>{t("consent.policy")}</Link>
      </p>
      {isDetailed && (
        <div className="mk-consent-details">
          {asked.map((purpose) => (
            <label key={purpose}>
              <input
                type="checkbox"
                checked={chosen.includes(purpose)}
                onChange={(event) =>
                  setChosen(
                    event.target.checked
                      ? [...chosen, purpose]
                      : chosen.filter((other) => other !== purpose),
                  )
                }
              />
              {t(`consent.${purpose}`)}
            </label>
          ))}
          <button type="button" className="mk-button-secondary" onClick={() => save(chosen)}>
            {t("consent.save")}
          </button>
        </div>
      )}
      <div className="mk-consent-actions">
        <button type="button" className="mk-button" onClick={() => save([])}>
          {t("consent.refuse")}
        </button>
        <button type="button" className="mk-button" onClick={() => save(asked)}>
          {t("consent.accept")}
        </button>
        {!isDetailed && asked.length > 1 && (
          <button type="button" className="mk-link" onClick={() => setDetailed(true)}>
            {t("consent.choose")}
          </button>
        )}
      </div>
    </section>
  );
}

/** Opens the choice again, from the footer of every page, when there is something to choose. */
export function ConsentSettingsButton() {
  const { t, config } = useStore();
  if (config.consentPurposes.length === 0) return null;
  return (
    <button type="button" className="mk-link" onClick={() => consent.ask()}>
      {t("consent.settings")}
    </button>
  );
}
