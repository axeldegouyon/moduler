# Add a supplier adapter

Moduler only defines the supplier port (US-14) and its contract suite (US-16). Each store builds the adapter for its own suppliers as a separate package. Checkout, shipping, the status page and the workflows never change when a supplier is added or replaced.

## Prerequisite

The supplier has an order API, official or one we can integrate. Before writing code, record the real contract: replay the supplier's calls and save each request and response as fixtures, stripped of personal data.

## What the adapter implements

| Port method | Returns |
| --- | --- |
| `placeOrder` | The supplier's order reference; idempotent on our order number |
| `cancelOrder`, `createReturn` | Done, or not supported (declared in `capabilities`) |
| `getOrderSnapshot` | Supplier status, mapped stage or HOLD, tracking numbers and URLs, planned delivery date, message |
| `fetchCatalog` | Supplier SKUs with stock and cost (US-31) |
| `listShippingMethods`, `fetchShippingRates` | Methods and weight-band rates per country, with handling and transit days (US-42) |
| `capabilities` | What the supplier supports; missing capabilities fall back to the manual queue |

## The status map

The adapter ships a table from each supplier status to a Moduler stage: RECEIVED, PREPARING, SHIPPED, DELIVERED, CANCELLED, or HOLD. Problem statuses and any unknown status map to HOLD: the operator is alerted and the customer keeps seeing the last stage.

## Callbacks

If the supplier pushes updates, register a callback URL on the store's domain. The callback must:
- verify the supplier's token or signature in constant time;
- be recorded in the webhook inbox, so it is processed once;
- re-read the order through `getOrderSnapshot` rather than trusting the payload.

## Done when

- The adapter passes the contract suite, including replay of the recorded fixtures.
- It is published as its own package, and the store config points the supplier's `adapter_key` to it.
- Credentials live in the environment, and the supplier receives only fulfilment fields.
- A data processing agreement is signed with the supplier, and its written approval is on file if the API is not officially public.
