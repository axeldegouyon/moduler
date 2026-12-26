# Invoices, VAT and disputes

## Before the first order

In **Store settings**, fill in:

| Setting | Use |
|---|---|
| **Company name**, **Company address** | The seller on every invoice |
| **Time zone of the invoice dates** | Which day, and which year, an invoice belongs to |
| **Legal notice at the bottom of the invoices** | VAT number, registration number, and what your country requires |

Have a sample checked by an accountant. An invoice that was issued cannot be changed.

## Invoices and credit notes

- An invoice is issued with each order and attached to its confirmation. The customer also finds it on the page of the order.
- A refund issues a credit note, and so does the cancellation of an order for what was not refunded yet.
- Numbers follow each other without a gap, and start again each calendar year: `2026-000001` for invoices, `CN-2026-000001` for credit notes.
- The database refuses to change an invoice. To correct one, open **Store operations**, **Invoices and VAT**, and issue a credit note. It corrects the documents only: it sends no money back. Refund the customer from the order.
- A credit note is spread over the VAT rates of its invoice in proportion, and never exceeds what is left of it.
- A job issues every hour what is missing for the orders of the last 3 days. Older orders without an invoice, from before Moduler had them, get none.

The PDF is written in the language of the order. Its font covers Latin, Greek and Cyrillic letters, not Chinese, Japanese, Korean or Arabic ones.

## VAT per country

The top of the same page adds up the VAT between two days, by country of delivery, rate and currency, with credit notes deducted. **Export CSV** gives the file for the declaration, for example the One-Stop Shop.

## Disputes

A customer can contest a payment at their bank or at PayPal. Add the dispute events to the [webhooks](open-a-store.md#3-take-real-payments) of each provider. Then:

1. The operators are alerted, with the amount and the last day to answer, and once a day during the last 3 days.
2. The commission of the affiliate on this order is held.
3. An operator answers on the site of the provider. **Store operations**, **Disputes**, and the page of the order, link to it.
4. When the provider decides, the commission is released if the store wins, and cancelled if it loses. If the message of the provider never came, an operator records the result.

A lost dispute issues no credit note by itself: ask your accountant, then issue it from the page of the invoices. It is not in the daily profit and loss either.
