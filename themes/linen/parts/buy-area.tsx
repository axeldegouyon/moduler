import {
  AddToCart,
  DeliveryEstimate,
  SelectedPrice,
  StickyBuyBar,
  SubscriptionOption,
  TrustBar,
  VariantPicker,
  VolumeTiers,
} from "@modulerjs/storefront-kit";
import type { ThemeContext } from "@modulerjs/storefront-kit/theme";
import type { LinenText } from "../texts.ts";

/** Everything needed to buy, in the order that answers a shopper's questions. */
export function BuyArea({ context }: { context: ThemeContext<LinenText> }) {
  return (
    <div className="buy-area">
      <SelectedPrice />
      <VariantPicker />
      <VolumeTiers />
      <SubscriptionOption />
      <TrustBar paymentMethods={context.paymentMethods} />
      <DeliveryEstimate />
      <StickyBuyBar>
        <AddToCart />
      </StickyBuyBar>
    </div>
  );
}
