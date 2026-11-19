import { parse } from "csv-parse/sync";

export type CsvRow = Record<string, string>;

/**
 * Parses GTFS CSV text (header row first) into objects keyed by column name.
 * Handles quoted fields, CRLF line endings and a leading BOM.
 */
export function parseCsv(text: string | Buffer): CsvRow[] {
  return parse<CsvRow>(text, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    trim: true,
  });
}
