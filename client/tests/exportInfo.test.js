import test from 'node:test'
import assert from 'node:assert/strict'
import { readExportInfo, describeExport } from '../src/features/schedule-history/exportInfo.js'

// The page's reading of the export response, and the messages it shows. The button and the download itself need a
// real browser, so they are checked by hand; see the steps given with this feature.

const headers = (values) => new Headers(values)
const FALLBACK = 'schedule-history-fallback.csv'

test('the file name, the counts and the cut-short flag are read from the response', () => {
  const info = readExportInfo(headers({
    'Content-Disposition': 'attachment; filename="schedule-history-2026-11-10.csv"',
    'X-Export-Row-Count': '60', 'X-Export-Total': '60', 'X-Export-Cap': '10000', 'X-Export-Truncated': 'false',
  }), FALLBACK)
  assert.deepEqual(info, { filename: 'schedule-history-2026-11-10.csv', count: 60, total: 60, cap: 10000, truncated: false })
})

test('a response with no usable headers falls back to a safe name and unknown counts', () => {
  const info = readExportInfo(headers({}), FALLBACK)
  assert.deepEqual(info, { filename: FALLBACK, count: null, total: null, cap: null, truncated: false })
})

test('a file name that could point somewhere else is not used', () => {
  for (const bad of ['../../evil.csv', 'a/b.csv', 'a\\b.csv', 'evil name.csv', '']) {
    const info = readExportInfo(headers({ 'Content-Disposition': `attachment; filename="${bad}"` }), FALLBACK)
    assert.equal(info.filename, FALLBACK, bad)
  }
})

test('only the exact word true means the file was cut short', () => {
  for (const value of ['false', 'TRUE', '1', '', 'yes']) assert.equal(readExportInfo(headers({ 'X-Export-Truncated': value }), FALLBACK).truncated, false, value)
  assert.equal(readExportInfo(headers({ 'X-Export-Truncated': 'true' }), FALLBACK).truncated, true)
})

test('numbers that are not whole numbers are treated as unknown', () => {
  const info = readExportInfo(headers({ 'X-Export-Row-Count': 'abc', 'X-Export-Total': '', 'X-Export-Cap': 'NaN' }), FALLBACK)
  assert.deepEqual([info.count, info.total, info.cap], [null, null, null])
})

test('a finished export says how many entries it holds and where it was saved', () => {
  const note = describeExport({ filename: 'schedule-history-2026-11-10.csv', count: 60, total: 60, cap: 10000, truncated: false })
  assert.equal(note.tone, 'success')
  assert.equal(note.title, 'Exported 60 entries')
  assert.match(note.message, /schedule-history-2026-11-10\.csv/)
})

test('one entry is "entry", and large counts get thousands separators', () => {
  assert.equal(describeExport({ filename: 'f.csv', count: 1, total: 1, cap: 10000, truncated: false }).title, 'Exported 1 entry')
  assert.equal(describeExport({ filename: 'f.csv', count: 9500, total: 9500, cap: 10000, truncated: false }).title, 'Exported 9,500 entries')
})

test('an export without counts still reports success', () => {
  assert.equal(describeExport({ filename: 'f.csv', count: null, total: null, cap: null, truncated: false }).title, 'Export saved')
})

test('when the cap was hit the message says the file is NOT everything, and how to fix it', () => {
  const note = describeExport({ filename: 'f.csv', count: 10000, total: 25000, cap: 10000, truncated: true })
  assert.equal(note.tone, 'info')
  assert.equal(note.title, 'Only the newest 10,000 entries were exported')
  assert.match(note.message, /25,000 entries match, but one file holds at most 10,000/)
  assert.match(note.message, /Narrow the search, the action type or the dates/)
})
