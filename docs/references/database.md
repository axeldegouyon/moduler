# Moduler – Database (logical data model)

Moduler adds 29 entities to Medusa's own:
- in third normal form;
- with surrogate identifiers;
- with no email or phone as a key.

Each store has its own database (US-01). Medusa keeps products, variants, carts, orders, customers and promotions, and Moduler links to them through Medusa module links. Moduler also requires one attribute on Medusa variants: weight in grams, mandatory to publish.

![Moduler logical data model](../images/logical-data-model.png)

Source: [diagrams/logical-data-model.puml](../diagrams/logical-data-model.puml).

## Entities by area

| Area | Entities | Domain owner |
| --- | --- | --- |
| Product information | product_safety_info, approved_claim | ProductSafetyInfo, ApprovedClaim |
| Supply | supplier, supplier_product, supplier_shipping_method, shipping_rate, supplier_order, supplier_order_line, order_stage_event, shipment, inbound_webhook | SupplierOrder, SupplierProduct, ShippingRate, OrderStatusSyncWorkflow |
| Promotions and affiliates | affiliate, affiliate_promotion, cart_attribution, order_attribution, commission_entry, issued_coupon | Affiliate, Attribution, CommissionEntry, CouponIssuer |
| Events, consent, privacy | event_outbox, event_delivery, webhook_endpoint, consent_record, privacy_request | CommerceEvent, ConsentService, PrivacyService, OutgoingWebhookSink |
| Orders | withdrawal_statement, withdrawal_statement_line | WithdrawalStatement, WithdrawalWorkflow |
| Reviews | review_invite, review, review_photo | Review, ReviewService |
| Reporting | ad_spend_day, pnl_day_note | UnitEconomicsService |

**Association entities** resolve the many-to-many links:
- **supplier_order_line:** an order line split across suppliers.
- **affiliate_promotion:** an affiliate's creator codes.
- **event_delivery:** one row per event per sink, so a retry never sends twice.
- **withdrawal_statement_line:** the order lines a withdrawal covers.

**Key rules**
- **supplier_order** holds two separate states:
  - `handoff_status`: PENDING, SUBMITTED, IN_MANUAL_QUEUE or CANCELLED;
  - `stage`: RECEIVED, PREPARING, SHIPPED, DELIVERED or CANCELLED. The stage only moves forward.

  `supplier_status` keeps the supplier's raw code for operators only.
- **shipping_rate** is the local copy of each supplier's rate table, refreshed daily. Checkout reads only this table.
- **Saved cards** are never stored: Medusa's `account_holder` links a customer to the Stripe customer, and Stripe keeps the cards (US-46).
- **Daily P&L** is computed from orders and `ad_spend_day`. It is never stored.

## Personal and sensitive data

| Entity | Marked fields | Protection | Retention |
| --- | --- | --- | --- |
| affiliate | contact_email | Admin only | Erased 3 years after the last commission paid |
| commission_entry | none (amounts only) | Admin only | 10 years with accounting records |
| cart_attribution | affiliate link on a cart | Written only with marketing consent or a shopper-applied code | Deleted with the cart |
| issued_coupon | recipient_email | Single-use, expiring | Purged 90 days after expiry or redemption |
| event_outbox | subject_id | Pseudonymous id; allow-listed properties, no free-text PII | Purged 30 days after final delivery |
| webhook_endpoint | secret_encrypted | Encrypted at rest; never shown after creation | Deleted with the endpoint; deliveries purged with the outbox |
| consent_record | subject_id | Pseudonymous | Proof kept 5 years (to confirm with counsel) |
| privacy_request | email_hash | Hash only | 3 years as compliance proof |
| withdrawal_statement | customer_name, confirmation_email | Shown only to the operator and the customer | Order's legal retention (legal proof) |
| review_invite | token_hash | Hashed, single use | Purged at use or 30 days after expiry |
| review | display_name | Publish consent; removable on request | Life of the product page |
| review_photo | image file | Re-encoded, EXIF and GPS stripped, moderated | Deleted with the review |
| supplier_order, order_stage_event | none stored; shares order data | Supplier receives name, address, phone and items only | Order's legal retention |
| shipping_rate, ad_spend_day, pnl_day_note | none | Admin only | Kept while useful; not personal data |
