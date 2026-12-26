# Moduler – Database

PostgreSQL, the database Medusa runs on.

## Entities

![Data model](../images/logical-data-model.png)

### Settings

| Entity | Content |
|---|---|
| `store_setting` | The value of one setting of the store. There is a row for each one, even at its default |

### Product information

| Entity | Content |
|---|---|
| `product_safety_info` | The safety information of one product |
| `approved_claim` | A claim about a product, in one locale; shown to customers once approved |
| `price_day` | The price of a variant in one currency on one day; gives the lowest price of the 30 days before a sale |

### Supply

| Entity | Content |
|---|---|
| `supplier` | A supplier that fulfills orders, with its connector and its account; one is active |
| `supplier_product` | A variant as offered by one supplier |
| `supplier_shipping_method` | A shipping method offered by a supplier |
| `shipping_rate` | The price of a shipping method for one country and weight range, copied daily from the supplier |
| `supplier_order` | The part of an order handed off to one supplier |
| `unrouted_order` | A placed order that is not at the supplier yet, with its attempts; deleted once it is routed or cancelled |
| `supplier_order_line` | A supplier product sent for an order line, with its quantity and its cost when ordered; a bundle has one row per component |
| `order_stage_event` | A stage reached by a supplier order |
| `shipment` | A parcel of a supplier order |

### Promotions and affiliates

| Entity | Content |
|---|---|
| `affiliate` | A creator who earns commissions |
| `affiliate_promotion` | A creator code belonging to an affiliate |
| `cart_attribution` | The affiliate who referred a cart |
| `order_attribution` | The affiliate credited for an order |
| `commission_entry` | A commission owed to an affiliate for an order, or its reversal when a refund comes after payment |
| `affiliate_payout` | A payment made to an affiliate, by hand or through PayPal or Stripe, covering one or more commissions |
| `issued_coupon` | A single-use promotion issued to one recipient |

### Events, consent, privacy

| Entity | Content |
|---|---|
| `event_outbox` | A commerce event to deliver |
| `event_delivery` | The delivery of one event to one sink |
| `webhook_endpoint` | An outgoing webhook destination |
| `inbound_webhook` | A webhook call processed once, from a supplier or a payout provider, without its content |
| `consent_record` | A consent choice for one purpose |
| `privacy_request` | A request to export or erase personal data |

### Orders

| Entity | Content |
|---|---|
| `withdrawal_statement` | A customer's withdrawal from an order |
| `withdrawal_statement_line` | An order line and the quantity withdrawn |

### Subscriptions

| Entity | Content |
|---|---|
| `subscription` | A variant a customer receives and pays for at a regular interval |
| `subscription_renewal` | One renewal of a subscription, with its charge and its order |

The intervals a product offers are in the metadata of Medusa's product, `subscription_intervals_days`, so that they change and are cached with it.

### Reviews

| Entity | Content |
|---|---|
| `review_invite` | A single-use invitation to review an order |
| `review` | A customer's review of one order line |
| `review_photo` | A photo attached to a review |

### Accounts and logs

| Entity | Content |
|---|---|
| `operator_account` | The role and phone of an operator, or of a person who was invited. Medusa keeps the name, the email and the password |
| `sign_in_throttle` | The recent failures of an address or an email, which make the next attempts wait |
| `audit_log` | A change made in the admin, or one that was refused |
| `auth_log` | A sign-in, or an attempt that failed |

### Invoices and disputes

| Entity | Content |
|---|---|
| `invoice_series` | The last number given, per type of document and year |
| `invoice` | An invoice or a credit note, with everything it says |
| `invoice_vat_line` | Its amounts at one VAT rate |
| `payment_dispute` | A payment contested at Stripe or PayPal |

### Pages and search engines

| Entity | Content |
|---|---|
| `page` | A page written in the admin, with its type, status and use |
| `page_text` | The page in one language |
| `page_media` | A picture that the page shows |
| `media_file` | A picture of the library; the file is in the file storage |
| `media_text` | What the picture shows, in one language |
| `seo_text` | What search engines show of a product or a category, in one language |
| `path_record` | An address that a product, a category or a page has or had |

### Reporting

| Entity | Content |
|---|---|
| `ad_spend_day` | The advertising spend of one channel for a day |
| `pnl_day_note` | The explanation of a day's P&L |

## Personal Data

The periods are the defaults of the `retention` settings; each store can change them in the admin.

| Data | Where | Why we keep it | Deleted when | Deleted by |
|---|---|---|---|---|
| Affiliate's handle, display name, email and payout account | `affiliate` | Identifying, contacting and paying the affiliate | 3 years after the last commission paid; the row stays, anonymized, because `commission_entry` refers to it | Operator |
| Affiliate's commissions and payouts | `commission_entry`, `affiliate_payout` | Accounting records | After 10 years, with the accounting records | Operator |
| Affiliate link on a cart | `cart_attribution` | Crediting the affiliate | 90 days after the visit | Nightly job |
| Affiliate credited for an order | `order_attribution` | Crediting the affiliate | 3 years after the last commission paid | Operator |
| Coupon recipient's email | `issued_coupon` | Issuing the coupon | 90 days after expiry | Nightly job, erasure |
| Pseudonymous subject id, customer id, browser name and event properties | `event_outbox` | Delivering commerce events | After 30 days, once delivered | Nightly job, erasure |
| Pseudonymous subject id, customer id and consent choices | `consent_record` | Proof of consent | After 5 years; an erasure removes the customer id | Nightly job |
| Address and content of the emails sent, except those about orders | Medusa `notification` | Showing the operator what was sent | After 30 days | Nightly job, erasure |
| Hash of the requester's email | `privacy_request` | Proof of compliance | After 3 years | Nightly job |
| Customer's name and confirmation email | `withdrawal_statement` | Legal proof of the withdrawal | With the order, after its legal retention | Nightly job when the store turns it on, or operator |
| Customer's subscription, address reference, Stripe payment method id and mandate | `subscription`, `subscription_renewal` | Renewing the order and proving the mandate | 10 years after it was cancelled; an erasure cancels it | Nightly job when the store turns it on, or operator |
| Review invitation token, hashed | `review_invite` | Checking the invitation, once per order | 30 days after expiry | Nightly job |
| Reviewer's display name, title and review text | `review` | Publishing the review, with publish consent | On request | Operator, erasure |
| Review photo | `review_photo` | Publishing the review | With the review | Operator, erasure |
| Order progress, linked to the customer through the order | `supplier_order`, `order_stage_event` | Fulfilling and tracking the order | With the order, after its legal retention | Nightly job when the store turns it on, or operator |
| Error and hold reason, free text that may quote customer data | `supplier_order` | Resolving failed and held orders | With the supplier order | Operator |
| Tracking number and link | `shipment` | Tracking the parcel | With the supplier order | Operator |
| Manufacturer's and responsible person's name and address, when they are individuals | `product_safety_info` | Showing the product's safety information | With the product | Operator |
| Support email, and name and address of the company | `store_setting` | Showing the legal notice and contacting the store | When the operator replaces them | Operator |
| Account at a supplier, without its keys | `supplier` | Sending the orders | When the operator replaces it | Operator |
| Role, email and phone of an operator | `operator_account` | Giving access to the admin | With the account | Owner |
| Author of a change, with their email; names of the fields | `audit_log` | Knowing who changed what | After 1 year (`retention.auditLogDays`) | Nightly job |
| Email typed, address and browser of a sign-in | `auth_log` | Finding an intrusion | After 6 months (`retention.authLogDays`) | Nightly job; erasure for a customer or an affiliate |
| Keyed hash of an address or an email | `sign_in_throttle` | Slowing down those who guess | After 1 day | Nightly job |
| Name, address and email of the buyer | `invoice` | Accounting record that the law requires | With the order, after its legal retention; an erasure keeps it | Nightly job when the store turns it on |
| Dispute, linked to the customer through the order | `payment_dispute` | Answering the bank, holding the commission | With the order | Nightly job when the store turns it on |
| Identity of the staff member | `page`, `media_file`, `invoice`, `payment_dispute`, `operator_account`, `store_setting`, `product_safety_info`, `approved_claim`, `order_stage_event`, `affiliate_payout`, `webhook_endpoint`, `review`, `pnl_day_note` | Knowing who made the change | - | - |
| Cause of a day's result, free text that may name a person | `pnl_day_note` | Explaining a day's result | - | - |

An erasure also anonymizes the customer in Medusa, deletes their open carts, detaches their saved cards at Stripe and deletes their profile in the marketing tool. Orders stay as invoices.

With `retention.orders.automatic`, the nightly job deletes the orders that have not changed for `retention.orders.years`, 10 by default. It deletes everything that belongs to them, in Moduler and in Medusa, and the guest customer when nothing else refers to them. It is off by default. No job deletes commissions, payouts or affiliates: that is up to the operator.

Medusa also keeps the content of a checkout for 3 days in `workflow_execution`, then deletes it.

**Never stored:** saved cards (kept by Stripe), customer details sent to the supplier (shared from the order), inbound webhook content, the evidence of a dispute, and EXIF and GPS metadata of pictures.

## Security

### Access

| Who | Can do | Cannot do |
|---|---|---|
| Owner | Access every entity through the admin, including `affiliate`, `commission_entry`, `ad_spend_day` and the raw `supplier_status` | See a webhook secret after its creation, or the value of a key of the server |
| Manager | The same, without `operator_account`, `auth_log`, `audit_log`, `store_setting` and `supplier` | Change an account, a setting or a supplier |
| Support | See and change orders and customers, see their documents and disputes | See anything else, except the products, stock and promotions that an order shows |
| Customer | See their own `withdrawal_statement`, `subscription` and invoices | See `supplier_status` or operator-only data |
| Affiliate | See their own codes, `commission_entry` and `affiliate_payout` | See another affiliate's data or a customer's data |
| Supplier | Receive the customer's name, address and phone, and the items | Receive any other customer data |
| Checkout | Read shipping rates from `shipping_rate` | Read shipping rates from any other source |

### Conventions

| Rule | Reason |
|---|---|
| Each store has its own database | One store's data never mixes with another's |
| Tables are in third normal form, except `review.product_id`, copied from the order line, which never changes | The same fact is never stored twice and left to diverge |
| Costs, rates, amounts and payees are copied at the time of the order in `supplier_order`, `supplier_order_line`, `commission_entry` and `affiliate_payout` | A later change of cost or rate does not rewrite past margins and commissions |
| Keys are surrogate identifiers, except `key` in `store_setting`, `day` in `pnl_day_note`, and the promotion, cart or order that keys `affiliate_promotion`, `issued_coupon`, `cart_attribution` and `order_attribution`; and `key` in `sign_in_throttle` | Keys stay stable when business data changes |
| Medusa adds `created_at`, `updated_at` and `deleted_at` to every table; the diagram shows them only where Moduler reads them | Every row says when it changed |
| Days are stored as `YYYY-MM-DD` text | A day has no time zone, so it never shifts by one |
| An email or phone is never a key | Personal data does not spread through references, and can change or be erased |
| Webhook secrets are encrypted; review tokens and privacy requesters' emails are hashed | A database leak does not expose them in clear text |
| Medusa entities are reached through module links | Medusa's data is not duplicated |
| Many-to-many links use an association entity: `supplier_order_line`, `event_delivery`, `withdrawal_statement_line` | Each link is an explicit row that can carry its own data, such as a quantity |
| `audit_log`, `auth_log`, `invoice` and `invoice_vat_line` refuse an update, by a trigger | A log or an issued invoice cannot be altered |
| `invoice_series` is locked while a number is given, in the transaction that writes the invoice | Numbers have no gap and no double |
| `invoice.source` is unique | An order, a refund or a request gets one document |
| `payment_dispute` is unique per provider and reference, and an older message changes nothing | Webhooks can come twice or out of order |
| `commission_entry.is_held` is separate from `status` | A commission takes its course again when the dispute is won |
| `page.role` is unique | One page at most is the terms of sale |
| `page_text` is unique per language and path, and `path_record` per kind, language and path | An address leads to one thing |
| `page_media` follows the text of the page | A picture in use cannot be deleted |
| Every monetary amount has a `currency_code`, except in `commission_entry` where one code covers all amounts of the row | An amount is never read in the wrong currency |
| Weights end in `_g`; Medusa's own `product_variant.weight` is in grams | Grams are never confused with another unit |
| `product_safety_info.product_id` is unique | A product has one set of safety information |
| `price_day` is unique per variant, currency and day | The lowest prior price is read from one amount per day |
| One row of `supplier` at most has `is_active`, and its `adapter_key` never changes | New orders have one destination, and orders placed with a former supplier can still be followed |
| `store_setting` is keyed by the path of the setting, and `value` is checked by the schema of the code | A setting has one value; one that a new version refuses is replaced by its default when it is read, and reported |
| `unrouted_order` is written with the order | A paid order is never forgotten, even after a crash |
| `supplier_order.idempotency_key` is unique | A retry never creates a second supplier order |
| `supplier_order_line` is unique per supplier order, order line and supplier product, and `withdrawal_statement_line` per statement and order line | A line is never sent or withdrawn twice |
| The id of a subscription comes from its order line | Two deliveries of the same order event create one subscription |
| `inbound_webhook.external_event_id` is unique per `source`, and the row is written with the result of the processing | The same webhook is never processed twice, and one that failed can be sent again |
| `event_delivery` has one row per event, sink and webhook endpoint | A retry only targets the sink that failed, and `event_id` lets a sink drop a repeat |
| `affiliate.handle` is unique | A handle identifies one affiliate |
| `affiliate_promotion` is keyed by the promotion | A creator code belongs to one affiliate |
| `commission_entry` has one row per order, plus one per refund made after payment | An order or a refund is never counted twice |
| `cart_attribution` and `order_attribution` are keyed by the cart and the order | A cart or an order credits one affiliate at most |
| `review.order_line_item_id` is unique | A purchased line is reviewed once |
| `review_invite.order_id` is unique | An order gets one invitation |
| `subscription_renewal` is unique per subscription and date | A renewal is never charged twice |
| `subscription.is_ending` is set when the customer is told that the next delivery is the last one | Nothing is charged after it, even if the store offers the interval again |
| `shipping_rate` is unique per method, country and lowest weight | A cart matches one price per method |
| `ad_spend_day` is unique per day and channel | Importing the same spend again replaces it |
| `handoff_status` and `stage` are separate | Handing off an order and fulfilling it are tracked independently |
| `stage` only moves forward, and `order_stage_event` is unique per supplier order and stage | A late or repeated update cannot move an order back or add a duplicate step |
| `supplier_status` is for operators only | Supplier-specific codes do not reach customers |
| Checkout reads only `shipping_rate` | Checkout does not depend on a supplier being available |
| Daily P&L is computed from orders, supplier orders and `ad_spend_day`, never stored | The result cannot drift from its sources |
| `review_photo` is deleted with its review, and `event_delivery` with its outbox event | No orphaned rows |
