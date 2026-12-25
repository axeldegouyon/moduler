import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types";
import { Checkbox, Label, Text } from "@medusajs/ui";
import { useId, useState } from "react";
import { api, useAction, useApi } from "../lib/api";
import { useText } from "../lib/text";
import { FormDrawer, FormField, Panel, Ready } from "../lib/ui";

interface Offer {
  intervals_days: number[];
  notice_days: number;
  is_enabled: boolean;
}

/** @param text Intervals an operator typed. @returns The numbers; the server checks them. */
const parseIntervals = (text = "") =>
  text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(Number);

/** The switch of the subscription, and its intervals once it is on. */
function OfferFields({ offer }: { offer: Offer }) {
  const id = useId();
  const { t } = useText();
  const [isOffered, setOffered] = useState(offer.intervals_days.length > 0);
  return (
    <>
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={isOffered}
          onCheckedChange={(checked) => setOffered(checked === true)}
        />
        <Label htmlFor={id} size="small">
          {t("productSubscription.offer")}
        </Label>
      </div>
      {isOffered && (
        <FormField
          field={{
            name: "intervals",
            label: t("productSubscription.intervals"),
            hint: t("productSubscription.intervalsHint", { days: offer.notice_days }),
            value: offer.intervals_days.join(", "),
          }}
        />
      )}
    </>
  );
}

/** Whether a product is sold by subscription, and how often it can be delivered. */
export default function ProductSubscriptionWidget({ data }: DetailWidgetProps<AdminProduct>) {
  const { t } = useText();
  const path = `products/${data.id}/subscription`;
  const offer = useApi<Offer>(path);
  const { run } = useAction(offer.reload);
  return (
    <Panel
      title={t("productSubscription.title")}
      actions={
        offer.data?.is_enabled && (
          <FormDrawer
            button={t("common.edit")}
            title={t("productSubscription.title")}
            description={t("productSubscription.text")}
            onSubmit={({ intervals }) =>
              run(
                () =>
                  api(path, {
                    method: "POST",
                    body: { intervals_days: parseIntervals(intervals) },
                  }),
                t("productSubscription.saved"),
              )
            }
          >
            <OfferFields offer={offer.data} />
          </FormDrawer>
        )
      }
    >
      <Ready of={offer}>
        {({ is_enabled, intervals_days }) => (
          <Text className="px-6 py-4">
            {!is_enabled
              ? t("productSubscription.disabled")
              : intervals_days.length === 0
                ? t("productSubscription.none")
                : intervals_days.map((days) => t("subscriptions.days", { days })).join(", ")}
          </Text>
        )}
      </Ready>
    </Panel>
  );
}

export const config = defineWidgetConfig({ zone: "product.details.after" });
