// Building CSV files that open correctly in Excel and cannot run formulas.

// Put at the very start of the file so Excel reads it as UTF-8, and Arabic (or any non-English) text shows properly.
const BOM = '﻿';

// Excel ends each row with CR LF.
const LINE_END = '\r\n';

// A spreadsheet runs a cell as a formula when its text starts with one of these. Tab and carriage return count too,
// because some programs skip them before looking at the first character.
const FORMULA_START = /^[=+\-@\t\r]/;

// Makes text that starts like a formula plain text, by putting an apostrophe in front. The cell then shows the
// original text, and the apostrophe is not displayed.
function neutraliseFormula(text) {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

// One cell, ready to put in a CSV row.
//   a number     is written as it is (numbers are never treated as formulas).
//   empty        (null, undefined) becomes an empty cell.
//   any text     is made safe from formulas, and put in quotes, with its own quotes doubled, when it contains a
//                comma, a quote or a line break.
function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const text = neutraliseFormula(String(value));
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// A list of rows (each a list of cells) as the text of a CSV file, starting with the BOM.
function toCsv(rows) {
  return BOM + rows.map((row) => row.map(csvCell).join(',') + LINE_END).join('');
}

module.exports = { BOM, LINE_END, neutraliseFormula, csvCell, toCsv };
