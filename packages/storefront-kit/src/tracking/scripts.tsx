"use client";

import Script from "next/script";
import { useEffect } from "react";
import { useStore } from "../client/store.js";
import { useConsent } from "../consent/banner.js";
import { flushUmami, startMetaPixel } from "./track.js";

/**
 * Loads the measuring tools: Umami for everyone, because it is cookieless; its session
 * replay only with analytics consent; Meta's Pixel only with marketing consent.
 */
export function TrackingScripts() {
  const { config } = useStore();
  const choice = useConsent();
  const { umami, metaPixelId, flags } = config;
  const subjectId = choice?.marketing ? choice.subjectId : null;
  useEffect(() => {
    if (metaPixelId && subjectId) startMetaPixel(metaPixelId, subjectId);
  }, [metaPixelId, subjectId]);
  if (!umami) return null;
  return (
    <>
      <Script
        src={umami.scriptUrl}
        data-website-id={umami.websiteId}
        // The links of emails carry their token there.
        data-exclude-hash="true"
        strategy="afterInteractive"
        onReady={flushUmami}
      />
      {flags.sessionReplay && choice?.analytics && (
        <Script
          src={new URL("recorder.js", umami.scriptUrl).href}
          data-website-id={umami.websiteId}
          strategy="lazyOnload"
        />
      )}
    </>
  );
}
