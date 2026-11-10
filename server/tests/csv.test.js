const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BOM, LINE_END, neutraliseFormula, csvCell, toCsv } = require('../utils/csv');

// ---------- The file as a whole ----------

test('a CSV starts with the UTF-8 byte order mark, so Excel reads non-English text correctly', () => {
  const bytes = Buffer.from(toCsv([['a']]), 'utf8');
  assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
  assert.equal(BOM, '﻿');
});

test('rows end with CR LF, cells are separated by commas, and an empty list of rows is just the mark', () => {
  assert.equal(LINE_END, '\r\n');
  assert.equal(toCsv([['a', 'b'], ['c', 'd']]), '﻿a,b\r\nc,d\r\n');
  assert.equal(toCsv([]), '﻿');
});

test('empty cells keep their place in the row', () => {
  assert.equal(toCsv([['a', null, undefined, '', 'e']]), '﻿a,,,,e\r\n');
});

// ---------- Escaping ----------

test('plain text, spaces and non-English text are written as they are', () => {
  for (const text of ['Lina Ragab', '59-2010', ' padded ', 'sara.adel@guc.edu.eg', 'منى حسن', 'Zoë Müller', '日本語']) {
    assert.equal(csvCell(text), text);
  }
});

test('text with a comma is put in quotes', () => {
  assert.equal(csvCell('Adel, Sara'), '"Adel, Sara"');
});

test('quotes inside text are doubled, and the text is put in quotes', () => {
  assert.equal(csvCell('He said "no"'), '"He said ""no"""');
  assert.equal(csvCell('"'), '""""');
});

test('a line break inside text keeps it in one cell, in quotes', () => {
  assert.equal(csvCell('line one\nline two'), '"line one\nline two"');
  assert.equal(csvCell('line one\r\nline two'), '"line one\r\nline two"');
  assert.equal(csvCell('a\rb'), '"a\rb"');
});

test('a comma, a quote and a line break together are all handled', () => {
  assert.equal(csvCell('a, "b"\nc'), '"a, ""b""\nc"');
});

test('numbers are written as they are, and empty or non-finite values give an empty cell', () => {
  assert.equal(csvCell(2), '2');
  assert.equal(csvCell(0), '0');
  assert.equal(csvCell(-5), '-5'); // a number is never mistaken for a formula
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell(NaN), '');
  assert.equal(csvCell(Infinity), '');
});

// ---------- Formula protection ----------

test('text that starts like a formula gets an apostrophe in front, so it is shown as text and never run', () => {
  assert.equal(csvCell('=1+1'), "'=1+1");
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('-1'), "'-1");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('-'), "'-");
  assert.equal(csvCell('='), "'=");
});

test('a tab or a carriage return at the start counts too', () => {
  assert.equal(csvCell('\t=1+1'), "'\t=1+1");
  assert.equal(csvCell('\r=1'), `"'\r=1"`); // protected, and quoted because of the line break
});

test('a formula that also needs quoting is protected first and then quoted', () => {
  assert.equal(csvCell('=SUM(1,2)'), `"'=SUM(1,2)"`);
  assert.equal(csvCell('=HYPERLINK("http://x","click")'), `"'=HYPERLINK(""http://x"",""click"")"`);
});

test('those characters elsewhere in the text, or after a space, are left alone', () => {
  for (const text of ['a=b', 'a+b', 'a-b', 'sara@guc.edu.eg', 'x@y', ' =1+1', '1-2', '59-2010', 'ab=']) {
    assert.equal(csvCell(text), text);
  }
});

test('neutraliseFormula only touches text that starts like a formula', () => {
  assert.equal(neutraliseFormula('=x'), "'=x");
  assert.equal(neutraliseFormula('x='), 'x=');
  assert.equal(neutraliseFormula(''), '');
});

test('every cell of a row is protected, not only the first', () => {
  assert.equal(toCsv([['ok', '=evil()', '@evil', '-evil', '+evil']]), "﻿ok,'=evil(),'@evil,'-evil,'+evil\r\n");
});
