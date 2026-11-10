import { TYPE_LABEL, WEEK_DAYS, sortSessions, toMinutes, typeKey } from './time'
import { placementLabel, sessionGroupLabel } from './groups'

// ============================================================
// Req 49: download a processed schedule as a PDF.
// Draws the same weekly grid as the website (days as rows, time
// left to right, coloured lecture / tutorial / lab blocks, hatched
// days off) on one landscape A4 page.
// jspdf is loaded only when the button is clicked.
// ============================================================

// Same colours as index.css.
const INK = [22, 59, 50];
const MUTED = [82, 114, 100];
const LINE = [182, 211, 189];
const HEADER_BG = [246, 250, 245];
const BRAND = [35, 99, 71];

const TYPE_COLORS = {
  lecture: { main: [11, 41, 38], soft: [201, 228, 207] },
  tutorial: { main: [35, 99, 71], soft: [227, 242, 229] },
  lab: { main: [79, 127, 99], soft: [241, 248, 240] },
};

const PAGE_MARGIN = 12;
const DAY_COLUMN = 30;
const TRACK_PADDING = 4;
const HOUR_HEADER = 7;
const MAX_LANE = 24;

// Friday is the GUC weekend; only show it if something is scheduled.
function visibleDays(sessions) {
  return WEEK_DAYS.filter(
    (day) => day !== 'Friday' || sessions.some((session) => session.day === 'Friday'),
  );
}

function computeRange(sessions) {
  let start = 8 * 60;
  let end = 18 * 60;
  for (const session of sessions) {
    start = Math.min(start, Math.floor(toMinutes(session.startTime) / 60) * 60);
    end = Math.max(end, Math.ceil(toMinutes(session.endTime) / 60) * 60);
  }
  return { start, end };
}

// Overlapping sessions go on separate lanes (same logic as the website).
function assignLanes(daySessions) {
  const laneEnds = [];
  const lanes = new Map();
  for (const session of sortSessions(daySessions)) {
    const begin = toMinutes(session.startTime);
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= begin);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = toMinutes(session.endTime);
    lanes.set(session.id, lane);
  }
  return { lanes, count: Math.max(1, laneEnds.length) };
}

// Shorten text with "..." until it fits the given width.
function fitText(doc, text, maxWidth) {
  const value = String(text ?? '');
  if (doc.getTextWidth(value) <= maxWidth) return value;
  let short = value;
  while (short.length > 1 && doc.getTextWidth(`${short}...`) > maxWidth) {
    short = short.slice(0, -1);
  }
  return `${short.trimEnd()}...`;
}

// Diagonal stripes inside a rectangle, like the "day off" rows on screen.
function drawHatch(doc, x, y, width, height, step = 3) {
  doc.setDrawColor(228, 231, 236);
  doc.setLineWidth(0.15);
  for (let k = step; k < width + height; k += step) {
    const u1 = Math.max(0, k - height);
    const u2 = Math.min(width, k);
    doc.line(x + u1, y + (k - u1), x + u2, y + (k - u2));
  }
}

function drawHeader(doc, schedule, pageWidth) {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...BRAND);
  doc.text('Weekly schedule', PAGE_MARGIN, PAGE_MARGIN, { baseline: 'top' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text(
    `${schedule.student.fullName} (${schedule.student.studentId})`,
    PAGE_MARGIN,
    PAGE_MARGIN + 9,
    { baseline: 'top' },
  );

  doc.setTextColor(...MUTED);
  doc.text(
    `${schedule.term.name}, ${schedule.studyGroup ? placementLabel(schedule.studyGroup) : 'Individual schedule'}`,
    PAGE_MARGIN,
    PAGE_MARGIN + 14.5,
    { baseline: 'top' },
  );

  const generated = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  doc.setFontSize(8.5);
  doc.text('German University in Cairo', pageWidth - PAGE_MARGIN, PAGE_MARGIN + 1, {
    align: 'right',
    baseline: 'top',
  });
  doc.text(`Generated ${generated}`, pageWidth - PAGE_MARGIN, PAGE_MARGIN + 5.5, {
    align: 'right',
    baseline: 'top',
  });
}

function drawLegend(doc, y) {
  let x = PAGE_MARGIN;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);

  for (const type of ['lecture', 'tutorial', 'lab']) {
    doc.setFillColor(...TYPE_COLORS[type].main);
    doc.roundedRect(x, y, 3, 3, 0.5, 0.5, 'F');
    doc.setTextColor(...MUTED);
    doc.text(TYPE_LABEL[type], x + 4.5, y + 1.5, { baseline: 'middle' });
    x += 4.5 + doc.getTextWidth(TYPE_LABEL[type]) + 7;
  }

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.2);
  doc.rect(x, y, 3, 3, 'FD');
  drawHatch(doc, x, y, 3, 3, 1);
  doc.setTextColor(...MUTED);
  doc.text('Day off', x + 4.5, y + 1.5, { baseline: 'middle' });
}

function drawSessionBlock(doc, session, x, y, width, height) {
  const colors = TYPE_COLORS[typeKey(session.type)] ?? TYPE_COLORS.lecture;

  // Background and the coloured bar on the left.
  doc.setFillColor(...colors.soft);
  doc.roundedRect(x, y, width, height, 1, 1, 'F');
  doc.setFillColor(...colors.main);
  doc.rect(x, y, 1.1, height, 'F');

  const textX = x + 2.6;
  const textWidth = width - 3.8;
  let textY = y + 1.6;

  // Course code
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...colors.main);
  doc.text(fitText(doc, session.courseCode, textWidth), textX, textY, { baseline: 'top' });
  textY += 3.8;

  // Course name (up to two lines, only if there's room)
  const roomForName = height - 1.6 - 3.8 - 3.4 - 3.1 - 1.2;
  const maxNameLines = Math.max(0, Math.min(2, Math.floor(roomForName / 2.9)));

  if (session.courseName && maxNameLines > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...INK);
    let lines = doc.splitTextToSize(session.courseName, textWidth);
    if (lines.length > maxNameLines) {
      lines = lines.slice(0, maxNameLines);
      lines[maxNameLines - 1] = fitText(doc, `${lines[maxNameLines - 1]}...`, textWidth);
    }
    for (const line of lines) {
      doc.text(line, textX, textY, { baseline: 'top' });
      textY += 2.9;
    }
    textY += 0.5;
  }

  // Time
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...colors.main);
  doc.text(`${session.startTime} - ${session.endTime}`, textX, textY, { baseline: 'top' });
  textY += 3.4;

  // Type, group and room
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...MUTED);
  const details = `${TYPE_LABEL[typeKey(session.type)] ?? session.type} ${sessionGroupLabel(session)}, ${session.room}`;
  doc.text(fitText(doc, details, textWidth), textX, textY, { baseline: 'top' });
}

export async function downloadSchedulePdf(schedule) {
  const { jsPDF } = await import('jspdf');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  drawHeader(doc, schedule, pageWidth);
  drawLegend(doc, PAGE_MARGIN + 22);

  // ---- Grid geometry ----
  const sessions = schedule.sessions;
  const days = visibleDays(sessions);
  const { start, end } = computeRange(sessions);

  const rows = days.map((day) => {
    const daySessions = sessions.filter((session) => session.day === day);
    return { day, daySessions, ...assignLanes(daySessions) };
  });
  const totalLanes = rows.reduce((sum, row) => sum + row.count, 0);

  const gridTop = PAGE_MARGIN + 29;
  const footerSpace = 10;
  const available = pageHeight - PAGE_MARGIN - footerSpace - gridTop - HOUR_HEADER;
  const laneHeight = Math.min(MAX_LANE, available / totalLanes);

  const gridWidth = pageWidth - PAGE_MARGIN * 2;
  const gridHeight = HOUR_HEADER + totalLanes * laneHeight;
  const trackX = PAGE_MARGIN + DAY_COLUMN + TRACK_PADDING;
  const trackWidth = gridWidth - DAY_COLUMN - TRACK_PADDING * 2;
  const xFor = (minutes) => trackX + ((minutes - start) / (end - start)) * trackWidth;

  const hours = [];
  for (let minute = start; minute <= end; minute += 60) hours.push(minute);

  // ---- Frame and hour header ----
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_MARGIN, gridTop, gridWidth, gridHeight, 1.5, 1.5, 'FD');

  doc.setFillColor(...HEADER_BG);
  doc.rect(PAGE_MARGIN + 0.2, gridTop + 0.2, gridWidth - 0.4, HOUR_HEADER - 0.2, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text('Day', PAGE_MARGIN + 4, gridTop + HOUR_HEADER / 2, { baseline: 'middle' });
  for (const minute of hours) {
    doc.text(`${String(minute / 60).padStart(2, '0')}:00`, xFor(minute), gridTop + HOUR_HEADER / 2, {
      align: 'center',
      baseline: 'middle',
    });
  }

  // ---- Day rows ----
  let rowY = gridTop + HOUR_HEADER;

  rows.forEach((row, index) => {
    const rowHeight = row.count * laneHeight;
    const isOff = row.daySessions.length === 0;

    if (isOff) {
      drawHatch(doc, PAGE_MARGIN + DAY_COLUMN, rowY, gridWidth - DAY_COLUMN, rowHeight);
    }

    // Hour grid lines
    doc.setDrawColor(234, 237, 241);
    doc.setLineWidth(0.15);
    for (const minute of hours) {
      doc.line(xFor(minute), rowY, xFor(minute), rowY + rowHeight);
    }

    // Day label
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    const labelY = rowY + rowHeight / 2;
    doc.text(row.day, PAGE_MARGIN + 4, isOff ? labelY - 1.8 : labelY, { baseline: 'middle' });
    if (isOff) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTED);
      doc.text('Day off', PAGE_MARGIN + 4, labelY + 2.2, { baseline: 'middle' });
    }

    // Session blocks
    for (const session of row.daySessions) {
      const left = xFor(toMinutes(session.startTime));
      const right = xFor(toMinutes(session.endTime));
      const lane = row.lanes.get(session.id) ?? 0;
      drawSessionBlock(
        doc,
        session,
        left + 0.3,
        rowY + lane * laneHeight + 1,
        right - left - 0.8,
        laneHeight - 2,
      );
    }

    // Line under the row
    if (index < rows.length - 1) {
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.3);
      doc.line(PAGE_MARGIN, rowY + rowHeight, PAGE_MARGIN + gridWidth, rowY + rowHeight);
    }

    rowY += rowHeight;
  });

  // Day column divider and header underline
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.3);
  doc.line(PAGE_MARGIN + DAY_COLUMN, gridTop, PAGE_MARGIN + DAY_COLUMN, gridTop + gridHeight);
  doc.line(PAGE_MARGIN, gridTop + HOUR_HEADER, PAGE_MARGIN + gridWidth, gridTop + HOUR_HEADER);

  // ---- Days off summary ----
  const daysOff = (schedule.daysOff ?? []).filter((day) => day !== 'Friday');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(
    daysOff.length === 0 ? 'Days off: Friday only.' : `Days off: ${daysOff.join(', ')} (plus Friday).`,
    PAGE_MARGIN,
    gridTop + gridHeight + 5,
    { baseline: 'top' },
  );

  const safe = (value) => String(value).replace(/[^A-Za-z0-9-]+/g, '-');
  doc.save(`Schedule_${safe(schedule.student.studentId)}_${safe(schedule.term.name)}.pdf`);
}
