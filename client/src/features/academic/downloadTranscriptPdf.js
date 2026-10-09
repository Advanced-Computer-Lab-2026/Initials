// Requirement 56: create the displayed transcript locally, matching the
// schedule download flow. jsPDF is loaded only after the student clicks.
const BRAND = [35, 99, 71]
const INK = [22, 59, 50]
const MUTED = [82, 114, 100]

const EXAM_LABELS = {
  regular: 'Regular',
  'first-makeup': 'First makeup',
  'second-makeup': 'Second makeup',
}

function safeFilename(value) {
  return String(value || 'student').replace(/[^a-z0-9_-]+/gi, '_')
}

function gradeLabel(value) {
  return value == null || value === '' ? 'Not available' : String(value)
}

export async function downloadTranscriptPdf(transcript) {
  if (!transcript?.student || !transcript?.academicYear || !Array.isArray(transcript.terms)) {
    throw new Error('The displayed transcript is incomplete.')
  }

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const width = doc.internal.pageSize.getWidth()

  doc.setFillColor(...BRAND)
  doc.rect(0, 0, width, 28, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text('Academic Transcript', 14, 13)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(`Academic year ${transcript.academicYear}`, 14, 20)

  doc.setTextColor(...INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text(transcript.student.fullName, 14, 39)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...MUTED)
  doc.setFontSize(10)
  doc.text(`Student ID: ${transcript.student.studentId}`, 14, 46)

  let nextY = 54
  for (const term of transcript.terms) {
    if (nextY > 250) {
      doc.addPage()
      nextY = 18
    }

    doc.setTextColor(...INK)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.text(`${term.season} ${transcript.academicYear}`, 14, nextY)

    autoTable(doc, {
      startY: nextY + 4,
      head: [['Course', 'Course name', 'Attempt', 'Exam', 'Grade', 'Outcome']],
      body: term.results.map((result) => [
        result.course.code,
        result.course.name,
        String(result.attemptNumber),
        EXAM_LABELS[result.examType] || result.examType,
        gradeLabel(result.finalGrade),
        result.outcome,
      ]),
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.2, textColor: INK },
      headStyles: { fillColor: BRAND, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [246, 250, 245] },
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 58 },
        2: { cellWidth: 15, halign: 'center' },
        3: { cellWidth: 27 },
        4: { cellWidth: 19, halign: 'center' },
        5: { cellWidth: 23 },
      },
      margin: { left: 14, right: 14 },
    })
    nextY = doc.lastAutoTable.finalY + 12
  }

  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...MUTED)
    doc.text(`Generated from the GUC advising portal | Page ${page} of ${pages}`, 14, 289)
  }

  doc.save(`Transcript_${safeFilename(transcript.student.studentId)}_${safeFilename(transcript.academicYear)}.pdf`)
}
