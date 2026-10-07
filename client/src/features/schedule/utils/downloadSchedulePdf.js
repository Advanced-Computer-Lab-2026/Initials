import { TYPE_LABEL, sortSessions, typeKey } from './time'

// Req 49: download a processed schedule as a PDF file.
// jspdf is loaded only when the button is clicked, so it doesn't slow
// down the first page load.

// Same colours as the on-screen schedule (lecture, tutorial, lab).
const TYPE_COLORS = {
  lecture: { text: [47, 69, 194], fill: [234, 237, 251] },
  tutorial: { text: [154, 90, 10], fill: [251, 240, 223] },
  lab: { text: [28, 111, 77], fill: [226, 242, 234] },
};

const BRAND = [27, 58, 92];

export async function downloadSchedulePdf(schedule) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Heading
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...BRAND);
  doc.text('Weekly schedule', margin, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(23, 33, 47);
  doc.text(
    `${schedule.student.fullName} (${schedule.student.studentId})`,
    margin,
    26,
  );
  doc.setTextColor(90, 101, 119);
  doc.text(
    `${schedule.term.name}, group ${schedule.studyGroup}, status: ${schedule.status}`,
    margin,
    32,
  );

  const generated = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  doc.setFontSize(9);
  doc.text(`Generated ${generated}`, pageWidth - margin, 18, { align: 'right' });

  // One row per session, ordered by day and time.
  const sessions = sortSessions(schedule.sessions);
  const body = sessions.map((session) => [
    session.day,
    `${session.startTime} - ${session.endTime}`,
    session.courseCode,
    session.courseName,
    TYPE_LABEL[typeKey(session.type)] ?? session.type,
    session.groupNumber,
    session.room,
  ]);

  autoTable(doc, {
    startY: 38,
    margin: { left: margin, right: margin },
    head: [['Day', 'Time', 'Code', 'Course name', 'Type', 'Group', 'Location']],
    body,
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 2.5, textColor: [23, 33, 47] },
    headStyles: { fillColor: BRAND, textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 28, fontStyle: 'bold' },
      1: { cellWidth: 30 },
      2: { cellWidth: 24, fontStyle: 'bold' },
      4: { cellWidth: 24 },
      5: { cellWidth: 18, halign: 'center' },
      6: { cellWidth: 28 },
    },
    didParseCell(data) {
      if (data.section !== 'body' || data.column.index !== 4) return;
      const colors = TYPE_COLORS[typeKey(sessions[data.row.index].type)];
      if (colors) {
        data.cell.styles.textColor = colors.text;
        data.cell.styles.fillColor = colors.fill;
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // Days off under the table.
  const daysOff = (schedule.daysOff ?? []).filter((day) => day !== 'Friday');
  const finalY = doc.lastAutoTable?.finalY ?? 38;
  doc.setFontSize(10);
  doc.setTextColor(90, 101, 119);
  doc.text(
    daysOff.length === 0
      ? 'Days off: Friday only.'
      : `Days off: ${daysOff.join(', ')} (plus Friday).`,
    margin,
    finalY + 8,
  );

  const safe = (value) => String(value).replace(/[^A-Za-z0-9-]+/g, '-');
  doc.save(`Schedule_${safe(schedule.student.studentId)}_${safe(schedule.term.name)}.pdf`);
}
