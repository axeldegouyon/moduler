# Moduler – Database

PostgreSQL, the database Medusa runs on.

## Entities

![Data model](../images/logical-data-model.png)

### Product information

| Entity | Content |
|---|---|
| `product_safety_info` | The safety information of one product |
| `approved_claim` | A claim a product may state, in one locale |

### Supply

| Entity | Content |
|---|---|
| `supplier` | A supplier that fulfills orders |
| `supplier_product` | A variant as offered by one supplier |
| `supplier_shipping_method` | A shipping method offered by a supplier |
| `shipping_rate` | The price of a shipping method for one country and weight range, copied daily from the supplier |
| `supplier_order` | The part of an order handed off to one supplier |
| `supplier_order_line` | An order line and the quantity sent to the supplier |
| `order_stage_event` | A stage reached by a supplier order |
| `shipment` | A parcel of a supplier order |
| `inbound_webhook` | A webhook call received, without its content |

### Promotions and affiliates

| Entity | Content |
|---|---|
| `affiliate` | A creator who earns commissions |
| `affiliate_promotion` | A creator code belonging to an affiliate |
| `cart_attribution` | The affiliate who referred a cart |
| `order_attribution` | The affiliate credited for an order |
| `commission_entry` | A commission owed to an affiliate for an order |
| `issued_coupon` | A single-use promotion issued to one recipient |

### Events, consent, privacy

| Entity | Content |
|---|---|
| `event_outbox` | A commerce event to deliver |
| `event_delivery` | The delivery of one event to one sink |
| `webhook_endpoint` | An outgoing webhook destination |
| `consent_record` | A consent choice for one purpose |
| `privacy_request` | A request to export or erase personal data |

### Orders

| Entity | Content |
|---|---|
| `withdrawal_statement` | A customer's withdrawal from an order |
| `withdrawal_statement_line` | An order line and the quantity withdrawn |

### Reviews

| Entity | Content |
|---|---|
| `review_invite` | A single-use invitation to review an order |
| `review` | A customer's review of one order line |
| `review_photo` | A photo attached to a review |

### Reporting

| Entity | Content |
|---|---|
| `ad_spend_day` | The advertising spend of one channel for a day |
| `pnl_day_note` | The explanation of a day's P&L |

## Personal Data

| Data | Where | Why we keep it | Deleted when |
|---|---|---|---|
| Affiliate's handle, display name and email | `affiliate` | Identifying, contacting and paying the affiliate | 3 years after the last commission paid |
| Affiliate's commissions and payout reference | `commission_entry` | Accounting records | After 10 years, with the accounting records |
| Affiliate link on a cart | `cart_attribution` | Crediting the affiliate | With the cart |
| Affiliate credited for an order | `order_attribution` | Crediting the affiliate | 3 years after the last commission paid |
| Coupon recipient's email | `issued_coupon` | Issuing the coupon | 90 days after expiry or redemption |
| Pseudonymous subject id, customer id and event properties | `event_outbox` | Delivering commerce events | 30 days after final delivery |
| Pseudonymous subject id, customer id and consent choices | `consent_record` | Proof of consent | - |
| Hash of the requester's email | `privacy_request` | Proof of compliance | After 3 years |
| Customer's name and confirmation email | `withdrawal_statement` | Legal proof of the withdrawal | - |
| Review invitation token, hashed | `review_invite` | Checking the invitation | At use, or 30 days after expiry |
| Reviewer's display name, title and review text | `review` | Publishing the review, with publish consent | On request, or with the product page |
| Review photo | `review_photo` | Publishing the review | With the review |
| Order progress, linked to the customer through the order | `supplier_order`, `order_stage_event` | Fulfilling and tracking the order | - |
| Error and hold reason, free text that may quote customer data | `supplier_order` | Resolving failed and held orders | With the supplier order |
| Tracking number and link | `shipment` | Tracking the parcel | - |
| Manufacturer's and responsible person's name and address, when they are individuals | `product_safety_info` | Showing the product's safety information | - |
| Identity of the staff member | `approved_claim`, `pnl_day_note` | Knowing who approved or wrote it | - |
| Cause of a day's result, free text that may name a person | `pnl_day_note` | Explaining a day's result | - |

**Never stored:** saved cards (kept by Stripe), customer details sent to the supplier (shared from the order), inbound webhook content, and EXIF and GPS metadata of review photos.

## Security

### Access

| Who | Can do | Cannot do |
|---|---|---|
| Admin | Access `affiliate`, `commission_entry`, `shipping_rate`, `ad_spend_day` and `pnl_day_note` | See a webhook secret after its creation |
| Operator | See `withdrawal_statement` and the raw `supplier_status` | See a webhook secret after its creation |
| Customer | See their own `withdrawal_statement` | See `supplier_status` or admin-only data |
| Supplier | Receive the customer's name, address and phone, and the items | Receive any other customer data |
| Checkout | Read shipping rates from `shipping_rate` | Read shipping rates from any other source |

### Conventions

| Rule | Reason |
|---|---|
| Each store has its own database | One store's data never mixes with another's |
| Tables are in third normal form | The same fact is never stored twice and left to diverge |
| Keys are surrogate identifiers, except `day` in `pnl_day_note` and `sink` in `event_delivery` | Keys stay stable when business data changes |
| An email or phone is never a key | Personal data does not spread through references, and can change or be erased |
| Webhook secrets are encrypted; review tokens and privacy requesters' emails are hashed | A database leak does not expose them in clear text |
| Medusa entities are reached through module links | Medusa's data is not duplicated |
| Many-to-many links use an association entity: `supplier_order_line`, `affiliate_promotion`, `event_delivery`, `withdrawal_statement_line` | Each link is an explicit row that can carry its own data, such as a quantity |
| Every monetary amount has a `currency_code`, except in `commission_entry` where one code covers all amounts of the row | An amount is never read in the wrong currency |
| Weights end in `_g` | Grams are never confused with another unit |
| `product_safety_info.product_id` is unique | A product has one set of safety information |
| `supplier_order.idempotency_key` is unique | A retry never creates a second supplier order |
| `inbound_webhook.external_event_id` is unique per `source` | The same webhook is never processed as two events |
| `event_delivery` has one row per event per sink | A retry never sends twice |
| `affiliate.handle` is unique | A handle identifies one affiliate |
| `affiliate_promotion.promotion_id` is unique | A creator code belongs to one affiliate |
| `cart_attribution` and `order_attribution` are keyed by the cart and the order | A cart or an order credits one affiliate at most |
| `review.order_line_item_id` is unique | A purchased line is reviewed once |
| `handoff_status` and `stage` are separate | Handing off an order and fulfilling it are tracked independently |
| `stage` only moves forward | A late or repeated update cannot move an order back |
| `supplier_status` is for operators only | Supplier-specific codes do not reach customers |
| Checkout reads only `shipping_rate` | Checkout does not depend on a supplier being available |
| Daily P&L is computed from orders and `ad_spend_day`, never stored | The result cannot drift from its sources |
| `cart_attribution` is deleted with its cart, `review_photo` with its review, and `event_delivery` with its outbox event | No orphaned rows |
