const PDFDocument = require('pdfkit')

const examLabels = { regular: 'Regular', 'first-makeup': 'First makeup', 'second-makeup': 'Second makeup' }

// Render only the authorized transcript returned by the shared academic service.
// No files are written; buffering lets route errors stay JSON until generation succeeds.
function buildTranscriptPdf(transcript, { fontPath = process.env.TRANSCRIPT_PDF_FONT_PATH } = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true,
      info: { Title: `Academic transcript ${transcript.academicYear}` } })
    const chunks = []
    doc.on('data', chunk => chunks.push(chunk))
    doc.on('error', reject)
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    try {
      if (fontPath) doc.font(fontPath)
      const width = doc.page.width - 96
      const header = () => {
        doc.fillColor('#0b2b26').fontSize(18).text('Academic transcript', 48, 48, { width })
        doc.fontSize(11).text(`${transcript.student.fullName} | ${transcript.student.studentId}`, { width })
        doc.text(`Academic year: ${transcript.academicYear}`, { width }).moveDown()
      }
      doc.on('pageAdded', header)
      header()
      if (!transcript.terms.length) doc.text('No results are available for this attended year yet.')
      for (const term of transcript.terms) {
        if (doc.y > doc.page.height - 160) doc.addPage()
        doc.fillColor('#235347').fontSize(14).text(term.season, { width }).moveDown(0.5)
        for (const result of term.results) {
          const text = `${result.course.code} - ${result.course.name}\n` +
            `Credit hours: ${result.course.creditHours} | Attempt: ${result.attemptNumber} | ${examLabels[result.examType]}\n` +
            `Final course grade: ${result.finalGrade ?? 'Not available'} | Outcome: ${result.outcome}`
          doc.fontSize(10)
          const height = doc.heightOfString(text, { width })
          if (doc.y + height > doc.page.height - 60 && doc.y > 150) {
            doc.addPage()
            doc.fillColor('#235347').fontSize(14).text(`${term.season} (continued)`, { width }).moveDown(0.5)
          }
          doc.fillColor('#051f20').fontSize(10).text(text, { width }).moveDown()
        }
      }
      const { count } = doc.bufferedPageRange()
      for (let page = 0; page < count; page++) {
        doc.switchToPage(page)
        doc.fontSize(9).fillColor('#235347').text(`Page ${page + 1} of ${count}`, 48, doc.page.height - 32,
          { width, align: 'right', lineBreak: false })
      }
      doc.end()
    } catch (error) {
      doc.destroy()
      reject(error)
    }
  })
}

module.exports = { buildTranscriptPdf }
