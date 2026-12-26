import { cents } from "../../lib/money";

/** What is paid at one VAT rate, in the currency of the document. */
export interface VatAmounts {
  /** In percent. */
  rate: number;
  net: number;
  vat: number;
}

/**
 * Split an amount that includes VAT.
 *
 * @param gross The amount, VAT included.
 * @param rate The rate, in percent.
 * @returns The two parts, whose sum is the amount to the cent.
 */
export function splitVat(gross: number, rate: number): VatAmounts {
  const vat = cents((gross * rate) / (100 + rate));
  return { rate, net: cents(gross - vat), vat };
}

/**
 * Add lines up by rate.
 *
 * @param lines Amounts with VAT, each at one rate.
 * @returns One line per rate, lowest first; its VAT is rounded once, on the sum.
 */
export function vatByRate(lines: readonly { rate: number; gross: number }[]): VatAmounts[] {
  const totals = new Map<number, number>();
  for (const { rate, gross } of lines) totals.set(rate, cents((totals.get(rate) ?? 0) + gross));
  return [...totals].sort(([a], [b]) => a - b).map(([rate, gross]) => splitVat(gross, rate));
}

/** @param line Amounts at one rate. @returns The amount that includes VAT. */
const grossOf = ({ net, vat }: VatAmounts) => cents(net + vat);

/**
 * Take back what credit notes already gave from the amounts of an invoice.
 *
 * @param invoiced The amounts of the invoice.
 * @param credited The amounts of its credit notes, all together.
 * @returns What is left at each rate.
 */
export function remainingVat(
  invoiced: readonly VatAmounts[],
  credited: readonly VatAmounts[],
): VatAmounts[] {
  return invoiced.map(({ rate, net, vat }) => {
    const back = credited.filter((line) => line.rate === rate);
    return {
      rate,
      net: cents(net - back.reduce((sum, line) => sum + line.net, 0)),
      vat: cents(vat - back.reduce((sum, line) => sum + line.vat, 0)),
    };
  });
}

/**
 * Spread a refund over the rates of an invoice. Medusa refunds an amount and not items, so each
 * rate gives back its share of what is left.
 *
 * @param amount What is refunded, VAT included.
 * @param remaining What the credit notes before left of the invoice.
 * @returns The amounts to credit, never more than what is left; empty when nothing is.
 */
export function spreadCredit(amount: number, remaining: readonly VatAmounts[]): VatAmounts[] {
  const lines = remaining.filter((line) => grossOf(line) > 0);
  let left = cents(lines.reduce((sum, line) => sum + grossOf(line), 0));
  let due = Math.min(cents(amount), left);
  return lines.flatMap((line) => {
    const gross = grossOf(line);
    const share = left > 0 ? cents((due * gross) / left) : 0;
    left = cents(left - gross);
    due = cents(due - share);
    if (share <= 0) return [];
    // The last credit takes what is left as it is, so that no cent of VAT stays behind.
    return [share === gross ? line : splitVat(share, line.rate)];
  });
}
