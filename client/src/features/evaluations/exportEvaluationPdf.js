import { dateTimeLabel, groupByDay, rangeLabel } from './cairoFormat'

// Same palette as the schedule and transcript PDFs.
const INK = [22, 59, 50]
const MUTED = [82, 114, 100]
const BRAND = [35, 99, 71]
const HEADER_BG = [227, 242, 229]

const safe = (text) => String(text || '').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')
const people = (members = []) => members.map((m) => `${m.fullName || m.email}${m.studentId ? ` (${m.studentId})` : ''}`).join('\n')

// Downloads the evaluation timetable built from GET /api/evaluations/:id/dashboard.
export default async function exportEvaluationPdf(dashboard) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  if (dashboard.project) {
    const { project, person } = dashboard
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    const slotById = new Map(project.slots.map(slot => [slot._id, slot]))
    doc.setTextColor(...BRAND).setFont('helvetica', 'bold').setFontSize(16)
    doc.text(`${project.course.courseCode} · ${project.title}`, 14, 18)
    doc.setTextColor(...MUTED).setFont('helvetica', 'normal').setFontSize(10)
    doc.text(project.course.name, 14, 25)
    autoTable(doc, {
      startY: 32,
      head: [['Evaluator', 'Team members', 'Attending', 'Time (Cairo)', 'Room', 'Status']],
      body: project.teams.map(team => {
        const slot = slotById.get(team.booking?.slot)
        const status = team.issue || (team.booking ? team.booking.automatic ? 'Automatically assigned' : 'Booked' : 'Unbooked')
        const conflicts = team.booking?.conflicts?.map(item => `${person(item.student)} (${item.type})`).join(', ')
        return [team.evaluator ? person(team.evaluator) : 'Unassigned', team.members.map(person).join('\n'),
          team.booking?.attendees.map(person).join('\n') || '—',
          slot ? `${dateTimeLabel(slot.start)} / ${rangeLabel(slot.start, slot.end)}` : '—', slot?.room || '—',
          conflicts ? status + '\nConflicts: ' + conflicts : status]
      }),
      styles: { fontSize: 9, textColor: INK, cellPadding: 2.2, valign: 'top' },
      headStyles: { fillColor: HEADER_BG, textColor: INK, fontStyle: 'bold' },
    })
    doc.save(`Evaluation_${safe(project.course.courseCode)}_${safe(project.title)}.pdf`)
    return
  }
  const { event, summary, slots, teamsWithoutBooking } = dashboard
  const course = event.courseOffering?.course
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const width = doc.internal.pageSize.getWidth()
  const margin = 14

  doc.setTextColor(...BRAND).setFont('helvetica', 'bold').setFontSize(17)
  doc.text(`${course?.courseCode || ''} ${event.title}`.trim(), margin, 18)
  doc.setTextColor(...MUTED).setFont('helvetica', 'normal').setFontSize(10)
  doc.text([
    course?.name || '',
    `Slot length ${event.slotMinutes} min · Teams of ${event.minTeamSize}–${event.maxTeamSize} · Registration deadline ${dateTimeLabel(event.registrationDeadline)} (Cairo)`,
    `${summary.booked} of ${summary.slots} slots booked · ${summary.studentsBooked} students booked · ${summary.teamsWithoutBooking} teams without a booking`,
  ], margin, 25)
  doc.text(`Exported ${dateTimeLabel(new Date())}`, width - margin, 18, { align: 'right' })

  const table = (startY, head, body, extra = {}) => autoTable(doc, {
    startY, head: [head], body, margin: { left: margin, right: margin },
    styles: { fontSize: 9, textColor: INK, cellPadding: 2.2, valign: 'top', lineColor: [205, 216, 209], lineWidth: 0.1 },
    headStyles: { fillColor: HEADER_BG, textColor: INK, fontStyle: 'bold' },
    ...extra,
  })
  const heading = (text) => {
    let y = (doc.lastAutoTable?.finalY ?? 34) + 10
    if (y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); y = 18 }
    doc.setTextColor(...BRAND).setFont('helvetica', 'bold').setFontSize(12).text(text, margin, y)
    return y + 3
  }

  const booked = slots.filter((slot) => slot.team)
  let y = 42
  doc.setTextColor(...BRAND).setFont('helvetica', 'bold').setFontSize(12).text('Booked evaluations', margin, y - 3)
  if (booked.length === 0) {
    doc.setTextColor(...MUTED).setFont('helvetica', 'normal').setFontSize(10).text('No team has booked a slot yet.', margin, y + 3)
    doc.lastAutoTable = { finalY: y + 3 }
  } else {
    const body = groupByDay(booked).flatMap((day) => [
      [{ content: day.label, colSpan: 4, styles: { fontStyle: 'bold', fillColor: [246, 250, 245] } }],
      ...day.slots.map((slot) => [rangeLabel(slot.start, slot.end), slot.room, slot.team.leader?.fullName || '—', people(slot.team.members)]),
    ])
    table(y, ['Time', 'Room', 'Leader', 'Team members'], body, { columnStyles: { 0: { cellWidth: 28 }, 1: { cellWidth: 28 }, 2: { cellWidth: 55 } } })
  }

  if (teamsWithoutBooking.length) {
    y = heading(`Teams without a booking (${teamsWithoutBooking.length})`)
    table(y, ['Leader', 'Team members'], teamsWithoutBooking.map((team) => [team.leader?.fullName || '—', people(team.members)]), { columnStyles: { 0: { cellWidth: 60 } } })
  }

  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setTextColor(...MUTED).setFont('helvetica', 'normal').setFontSize(8)
    doc.text(`Page ${page} of ${pages}`, width - margin, doc.internal.pageSize.getHeight() - 8, { align: 'right' })
  }
  doc.save(`Evaluation_${safe(course?.courseCode)}_${safe(event.title)}.pdf`)
}
