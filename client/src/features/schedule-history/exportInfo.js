// What the schedule history export tells the page, and what the page tells the person (req 126).

// A file name taken from the response must be a plain name, so it can never point to another folder.
const SAFE_FILE_NAME = /^[\w.-]+$/

function fileNameFrom(disposition) {
  const match = /filename="([^"]+)"/.exec(disposition ?? '')
  return match && SAFE_FILE_NAME.test(match[1]) ? match[1] : null
}

function wholeNumber(text) {
  const number = Number.parseInt(text, 10)
  return Number.isInteger(number) ? number : null
}

// Reads the headers of the export response: the file name, how many entries are in the file, how many matched,
// the most one file holds, and whether the file was cut short because more matched than that.
// `headers` is a fetch Headers object; `fallbackName` is used when the server sent no usable file name.
export function readExportInfo(headers, fallbackName) {
  return {
    filename: fileNameFrom(headers.get('Content-Disposition')) ?? fallbackName,
    count: wholeNumber(headers.get('X-Export-Row-Count')),
    total: wholeNumber(headers.get('X-Export-Total')),
    cap: wholeNumber(headers.get('X-Export-Cap')),
    truncated: headers.get('X-Export-Truncated') === 'true',
  }
}

const formatCount = (count) => count.toLocaleString('en-US')

// The message to show after a finished export: { tone, title, message }.
// When the cap was hit this is a warning the person must not miss: the file is NOT everything that matched.
export function describeExport(info) {
  if (info.truncated && info.count !== null && info.total !== null) {
    return {
      tone: 'info',
      title: `Only the newest ${formatCount(info.count)} entries were exported`,
      message: `${formatCount(info.total)} entries match, but one file holds at most ${formatCount(info.cap ?? info.count)}. `
        + `Narrow the search, the action type or the dates, then export again. The file was saved as ${info.filename}.`,
    }
  }
  const noun = info.count === 1 ? 'entry' : 'entries'
  return {
    tone: 'success',
    title: info.count === null ? 'Export saved' : `Exported ${formatCount(info.count)} ${noun}`,
    message: `The file was saved as ${info.filename}.`,
  }
}
