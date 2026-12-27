"use client";

import { useStore } from "@modulerjs/storefront";
import Link from "next/link";

/** A page that does not exist. */
export default function NotFound() {
  const { href, t } = useStore();
  return (
    <div className="narrow">
      <h1>{t("notFound.title")}</h1>
      <p>{t("notFound.text")}</p>
      <Link href={href("/")} className="mk-button">
        {t("common.home")}
      </Link>
    </div>
  );
}
