// Spreadsheet apps run a cell that starts with = + - @ (or tab/CR) as a
// formula, so a customer named `=HYPERLINK("http://evil",…)` — typed into the
// public booking form — would execute when the export is opened in Excel.
// Prefixing an apostrophe makes the app show it as text. Plain numbers
// (including negatives like -12.50) are left alone so totals still add up.
const FORMULA_START = /^[=+\-@\t\r]/
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/

/** Neutralize a cell that a spreadsheet would treat as a formula. */
export function neutralizeFormula(s: string): string {
  return FORMULA_START.test(s) && !PLAIN_NUMBER.test(s) ? `'${s}` : s
}

/** Escape a single CSV cell per RFC 4180 (quote if it contains comma, quote, or newline). */
export function csvCell(value: string | number | null | undefined): string {
  const s = value == null ? "" : typeof value === "number" ? String(value) : neutralizeFormula(String(value))
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

/** Build a CSV string from a header row and data rows. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n")
}
