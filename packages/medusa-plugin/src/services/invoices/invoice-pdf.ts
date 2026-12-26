import { readFile } from "node:fs/promises";
import { documentTextsFor } from "@modulerjs/languages/documents";
import PDFDocument from "pdfkit";
import { cents, moneyText } from "../../lib/money";
import {
  type InvoiceContent,
  type InvoiceItem,
  type InvoiceParty,
  type InvoiceRecord,
  vatOf,
} from "../../modules/invoices/service";

const MARGIN = 48;
const PAGE_WIDTH = 595.28;
const WIDTH = PAGE_WIDTH - 2 * MARGIN;
/** Under this height starts the footer. */
const BOTTOM = 770;
const GREY = "#595959";
const BLACK = "#1a1a1a";

/** The columns of the items: where they end, and how wide they are. */
const COLUMNS = {
  title: { x: MARGIN, width: 200 },
  quantity: { x: 250, width: 32 },
  unit: { x: 286, width: 72 },
  rate: { x: 362, width: 44 },
  net: { x: 410, width: 66 },
  gross: { x: 480, width: 67 },
} as const;

let fonts: Promise<{ regular: Buffer; bold: Buffer }> | undefined;

/** @returns The fonts of the documents, which write every European language. */
function loadFonts() {
  const read = (name: string) => readFile(require.resolve(`dejavu-fonts-ttf/ttf/${name}.ttf`));
  fonts ??= Promise.all([read("DejaVuSans"), read("DejaVuSans-Bold")]).then(([regular, bold]) => ({
    regular,
    bold,
  }));
  return fonts;
}

/**
 * Work out the price without VAT of each item, so that the column adds up to the total at its
 * rate, to the cent.
 *
 * @param items The items.
 * @returns The price without VAT of each one, in the same order.
 */
export function netPrices(items: readonly InvoiceItem[]): number[] {
  const sums = new Map<number, { gross: number; net: number }>();
  return items.map(({ rate, gross }) => {
    const before = sums.get(rate) ?? { gross: 0, net: 0 };
    const sum = cents(before.gross + gross);
    const net = cents(sum - cents((sum * rate) / (100 + rate)));
    sums.set(rate, { gross: sum, net });
    return cents(net - before.net);
  });
}

/**
 * Draw an invoice or a credit note. The same record always gives the same document.
 *
 * @param invoice The record, with its VAT lines.
 * @returns The PDF.
 */
export async function renderInvoicePdf(invoice: InvoiceRecord): Promise<Buffer> {
  const { regular, bold } = await loadFonts();
  const content = invoice.content as unknown as InvoiceContent;
  const { locale } = content;
  const t = documentTextsFor(locale);
  const fill = (text: string, values: Record<string, unknown>) =>
    text.replace(/\{(\w+)\}/g, (_match, name: string) => String(values[name] ?? ""));
  const sign = invoice.type === "CREDIT_NOTE" ? -1 : 1;
  const money = (amount: number) => moneyText(amount * sign, invoice.currency_code, locale);
  const percent = (rate: number) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
      rate / 100,
    );
  const day = (value: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
      new Date(`${value}T00:00:00Z`),
    );
  const title = invoice.type === "INVOICE" ? t.invoice : t.creditNote;
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 0 },
    bufferPages: true,
    font: null as never,
    lang: locale,
    info: {
      Title: `${title} ${invoice.number}`,
      Author: content.seller.name,
      CreationDate: new Date(`${invoice.issued_on}T00:00:00Z`),
    },
  });
  const done = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.registerFont("regular", regular);
  doc.registerFont("bold", bold);

  const write = (
    text: string,
    x: number,
    y: number,
    options: PDFKit.Mixins.TextOptions = {},
    style: { bold?: boolean; size?: number; color?: string } = {},
  ) => {
    doc
      .font(style.bold ? "bold" : "regular")
      .fontSize(style.size ?? 8.5)
      .fillColor(style.color ?? BLACK)
      .text(text, x, y, options);
    return doc.y;
  };
  const rule = (y: number) =>
    doc
      .moveTo(MARGIN, y)
      .lineTo(PAGE_WIDTH - MARGIN, y)
      .lineWidth(0.5)
      .strokeColor("#c4c4c4")
      .stroke();
  /** @param height What must fit. @param y Where it would start. @returns Where it starts. */
  const fit = (height: number, y: number) => {
    if (y + height <= BOTTOM) return y;
    doc.addPage();
    return MARGIN;
  };

  write(content.storeName, MARGIN, MARGIN, { width: 240 }, { bold: true, size: 13 });
  write(title, 300, MARGIN, { width: 247, align: "right" }, { bold: true, size: 17 });
  const facts: [string, string][] = [
    [t.number, invoice.number],
    [t.date, day(invoice.issued_on)],
    [t.order, String(content.orderNumber)],
    [t.orderDate, day(content.orderedOn)],
  ];
  let y = MARGIN + 28;
  for (const [label, value] of facts) {
    write(label, 300, y, { width: 120, align: "right" }, { color: GREY });
    y = write(value, 426, y, { width: 121, align: "right" }) + 2;
  }

  const party = (label: string, { name, address, ...rest }: InvoiceParty, x: number, top: number) =>
    [
      name,
      ...address,
      rest.email,
      rest.registrationNumber && `${t.registrationNumber}: ${rest.registrationNumber}`,
      rest.vatNumber && `${t.vatNumber}: ${rest.vatNumber}`,
    ].reduce<number>(
      (at, line, index) =>
        line ? write(line, x, at + 1, { width: 155 }, { bold: index === 0 }) : at,
      write(label, x, top, { width: 155 }, { color: GREY }),
    );
  y += 18;
  y =
    Math.max(
      party(t.seller, content.seller, MARGIN, y),
      party(t.buyer, content.buyer, 220, y),
      content.deliveredTo ? party(t.deliveredTo, content.deliveredTo, 392, y) : 0,
    ) + 22;

  if (content.corrects) {
    const { number, issuedOn } = content.corrects;
    const reasons = {
      REFUND: t.refund,
      CANCELLATION: t.cancellation,
      CORRECTION: t.correction,
      ORDER: "",
    };
    y = write(fill(t.corrects, { number, date: day(issuedOn) }), MARGIN, y, {}, { bold: true });
    y = write(fill(reasons[invoice.reason], { number: content.orderNumber }), MARGIN, y + 3);
    if (content.comment) y = write(content.comment, MARGIN, y + 3, { width: WIDTH });
    y += 16;
  }

  if (content.items.length > 0) {
    const heading = (at: number) => {
      const style = { color: GREY, size: 7.5 };
      write(t.description, COLUMNS.title.x, at, { width: COLUMNS.title.width }, style);
      const end = Math.max(
        ...(
          [
            ["quantity", t.quantity],
            ["unit", t.unitNet],
            ["rate", t.rate],
            ["net", t.net],
            ["gross", t.gross],
          ] as const
        ).map(([name, label]) =>
          write(label, COLUMNS[name].x, at, { width: COLUMNS[name].width, align: "right" }, style),
        ),
      );
      rule(end + 4);
      return end + 11;
    };
    y = heading(y);
    const nets = netPrices(content.items);
    for (const [index, item] of content.items.entries()) {
      const name = item.isShipping ? `${t.shipping}: ${item.title}` : item.title;
      const { width } = COLUMNS.title;
      const height = doc.font("regular").fontSize(8.5).heightOfString(name, { width }) + 18;
      const start = fit(height, y);
      y = start < y ? heading(start) : start;
      const right = (column: keyof typeof COLUMNS, text: string) =>
        write(text, COLUMNS[column].x, y, { width: COLUMNS[column].width, align: "right" });
      const net = nets[index]!;
      right("quantity", String(item.quantity));
      right("unit", money(cents(net / item.quantity)));
      right("rate", percent(item.rate));
      right("net", money(net));
      right("gross", money(item.gross));
      let end = write(name, COLUMNS.title.x, y, { width });
      if (item.discount > 0) {
        const discount = fill(t.discount, { amount: money(item.discount) });
        end = write(discount, COLUMNS.title.x, end, { width }, { color: GREY, size: 7.5 });
      }
      y = end + 6;
    }
    rule(y);
    y += 12;
  }

  const vat = vatOf(invoice);
  const totals: [string, string, boolean?][] = [
    [t.totalNet, money(cents(vat.reduce((sum, line) => sum + line.net, 0)))],
    ...vat.map((line): [string, string] => [
      fill(t.vatAt, { rate: percent(line.rate) }),
      money(line.vat),
    ]),
    [t.totalGross, money(Number(invoice.total)), true],
  ];
  y = fit(totals.length * 16 + 10, y);
  for (const [label, amount, isTotal] of totals) {
    const style = { bold: isTotal, size: isTotal ? 10.5 : 8.5 };
    write(label, 286, y, { width: 150, align: "right" }, style);
    y = write(amount, 440, y, { width: 107, align: "right" }, style) + 4;
  }
  if (content.notes) {
    const height = doc
      .font("regular")
      .fontSize(8.5)
      .heightOfString(content.notes, { width: WIDTH });
    write(content.notes, MARGIN, fit(height, y + 20), { width: WIDTH });
  }

  const { start, count } = doc.bufferedPageRange();
  for (let index = 0; index < count; index++) {
    doc.switchToPage(start + index);
    const page = fill(t.page, { page: index + 1, pages: count });
    const footer = `${title} ${invoice.number} · ${content.seller.name} · ${page}`;
    write(footer, MARGIN, 800, { width: WIDTH, align: "center" }, { size: 7, color: GREY });
  }
  doc.end();
  return done;
}
