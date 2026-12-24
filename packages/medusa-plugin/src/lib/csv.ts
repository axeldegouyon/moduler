/** Characters that make a spreadsheet run a cell as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Write rows as CSV. Text that a spreadsheet would run as a formula is neutralized.
 *
 * @param columns The column names, in order.
 * @param rows The rows.
 * @returns The CSV document, with a header line.
 */
export function toCsv<K extends string>(
  columns: readonly K[],
  rows: readonly Partial<Record<K, unknown>>[],
): string {
  const cell = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") return String(value);
    const text = String(value);
    const safe = FORMULA_START.test(text) ? `'${text}` : text;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return [columns, ...rows.map((row) => columns.map((column) => row[column]))]
    .map((line) => line.map(cell).join(","))
    .join("\r\n");
}

/** Raised when a CSV document cannot be read. */
export class CsvError extends Error {
  /** @param message What is wrong, and on which line. */
  constructor(message: string) {
    super(message);
    this.name = "CsvError";
  }
}

/**
 * Read a CSV document with a header line.
 *
 * @param text The document.
 * @param required The columns it must have.
 * @returns One record per line, keyed by column.
 * @throws {CsvError} If a column is missing, a quote is not closed or a line is too short or long.
 */
export function parseCsv(text: string, required: readonly string[]): Record<string, string>[] {
  const rows: string[][] = [[""]];
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char;
      else if (source[i + 1] === '"') row[row.length - 1] += source[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") row.push("");
    else if (char === "\n") rows.push([""]);
    else row[row.length - 1] += char;
  }
  if (quoted) throw new CsvError("A quoted value is not closed");
  const [header, ...lines] = rows.filter((row) => row.length > 1 || row[0].trim() !== "");
  const columns = (header ?? []).map((name) => name.trim());
  const missing = required.filter((name) => !columns.includes(name));
  if (missing.length > 0) throw new CsvError(`Missing columns: ${missing.join(", ")}`);
  return lines.map((line, index) => {
    if (line.length !== columns.length) {
      throw new CsvError(`Row ${index + 2} has ${line.length} values, expected ${columns.length}`);
    }
    return Object.fromEntries(columns.map((name, column) => [name, line[column].trim()]));
  });
}
