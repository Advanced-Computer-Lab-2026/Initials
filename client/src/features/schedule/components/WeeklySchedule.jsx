import { SESSION_TYPES, TYPE_LABEL, WEEK_DAYS, sortSessions, timeRange, toMinutes, typeKey } from '../utils/time'
import { sessionGroupLabel, sessionGroupName } from '../utils/groups'

// Reusable weekly schedule: days are rows, time runs left to right,
// matching the layout of printed GUC schedules.
// Used by Req 31 (my schedule), Req 34 (swap groups), Req 28/29 (template
// preview) and Req 30 (assignment preview). Req 49 can print this view.

const LANE_HEIGHT = 104;

const TYPE_STYLES = {
  lecture: 'border-lecture bg-lecture-soft text-lecture',
  tutorial: 'border-tutorial bg-tutorial-soft text-tutorial',
  lab: 'border-lab bg-lab-soft text-lab',
};

const SWATCH = {
  lecture: 'bg-lecture-soft ring-1 ring-lecture',
  tutorial: 'bg-tutorial-soft ring-1 ring-tutorial',
  lab: 'bg-lab-soft ring-1 ring-lab',
};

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

// Put overlapping sessions on separate lanes so nothing hides behind anything.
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

function percent(value) {
  return `${value * 100}%`;
}

export function ScheduleLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted" aria-label="Session types">
      {SESSION_TYPES.map((type) => (
        <li key={type} className="flex items-center gap-2">
          <span className={`size-3 rounded-sm ${SWATCH[type]}`} aria-hidden="true" />
          {TYPE_LABEL[type]}
        </li>
      ))}
      <li className="flex items-center gap-2">
        <span className="day-off size-3 rounded-sm ring-1 ring-line" aria-hidden="true" />
        Day off
      </li>
    </ul>
  );
}

function SessionBlock({ session, style, conflict, onClick }) {
  const type = typeKey(session.type);
  const className =
    `absolute overflow-hidden rounded-md border px-2 py-1.5 text-left ${TYPE_STYLES[type] ?? ''} ` +
    (conflict ? 'ring-2 ring-danger ring-offset-1' : '') +
    (onClick ? ' cursor-pointer hover:brightness-95' : '');

  const label = `${session.courseCode} ${session.courseName ?? ''} ${TYPE_LABEL[type] ?? session.type}, ${sessionGroupName(session)}, ${session.day} ${timeRange(session)}, room ${session.room}`;

  const content = (
    <>
      <span className="block truncate text-sm font-bold leading-tight">{session.courseCode}</span>
      {session.courseName && (
        <span className="line-clamp-2 text-[11px] font-medium leading-snug text-ink/80">
          {session.courseName}
        </span>
      )}
      <span className="mt-0.5 block truncate text-xs font-medium tabular-nums">
        {session.startTime}–{session.endTime}
      </span>
      <span className="block truncate text-xs text-ink/70">
        {TYPE_LABEL[type] ?? session.type} {sessionGroupLabel(session)}, {session.room}
      </span>
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={className} style={style} title={label} aria-label={label} onClick={() => onClick(session)}>
        {content}
      </button>
    );
  }

  return (
    <div className={className} style={style} title={label} aria-label={label} role="group">
      {content}
    </div>
  );
}

// offDays: when given, those days are hatched as days off (used for group
// previews, where a study day can have no lectures yet).
export function WeeklyGrid({ sessions, conflictIds, onSessionClick, offDays }) {
  const days = visibleDays(sessions);
  const { start, end } = computeRange(sessions);
  const span = end - start;

  const hours = [];
  for (let minute = start; minute <= end; minute += 60) hours.push(minute);

  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface print:overflow-visible">
      <div className="min-w-[780px] print:min-w-0">
        <div className="grid grid-cols-[7.5rem_1fr] border-b border-line bg-paper/60">
          <div className="border-r border-line px-4 py-2 text-xs font-medium text-muted">Day</div>
          <div className="relative mx-5 h-8">
            {hours.map((minute) => (
              <span
                key={minute}
                className="absolute top-2 -translate-x-1/2 text-xs font-medium tabular-nums text-muted"
                style={{ left: percent((minute - start) / span) }}
              >
                {String(minute / 60).padStart(2, '0')}:00
              </span>
            ))}
          </div>
        </div>

        {days.map((day) => {
          const daySessions = sessions.filter((session) => session.day === day);
          const isOff = offDays ? offDays.includes(day) : daySessions.length === 0;
          const { lanes, count } = assignLanes(daySessions);
          const height = count * LANE_HEIGHT + 8;

          return (
            <div key={day} data-day-row className="grid grid-cols-[7.5rem_1fr] border-b border-line last:border-b-0">
              <div className="flex flex-col justify-center border-r border-line px-4 py-2">
                <span className="text-sm font-semibold text-ink">{day}</span>
                {isOff && <span className="text-xs text-muted">Day off</span>}
              </div>

              <div className={isOff ? 'day-off' : ''}>
                <div className="relative mx-5" style={{ height }}>
                  {hours.map((minute) => (
                    <span
                      key={minute}
                      className="absolute inset-y-0 w-px bg-line/70"
                      style={{ left: percent((minute - start) / span) }}
                      aria-hidden="true"
                    />
                  ))}

                  {daySessions.map((session) => {
                    const begin = toMinutes(session.startTime);
                    const finish = toMinutes(session.endTime);
                    return (
                      <SessionBlock
                        key={session.id}
                        session={session}
                        conflict={conflictIds?.has(session.id)}
                        onClick={onSessionClick}
                        style={{
                          left: percent((begin - start) / span),
                          width: `calc(${percent((finish - begin) / span)} - 3px)`,
                          top: (lanes.get(session.id) ?? 0) * LANE_HEIGHT + 6,
                          height: LANE_HEIGHT - 6,
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Compact day-by-day list for narrow screens.
export function ScheduleAgenda({ sessions, conflictIds, offDays }) {
  const days = visibleDays(sessions);
  const isOff = (day, daySessions) => (offDays ? offDays.includes(day) : daySessions.length === 0);

  return (
    <ol className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
      {days.map((day) => {
        const daySessions = sortSessions(sessions.filter((session) => session.day === day));

        return (
          <li key={day} className={`px-4 py-3 ${isOff(day, daySessions) ? 'day-off' : ''}`}>
            <p className="text-sm font-semibold text-ink">{day}</p>
            {daySessions.length === 0 ? (
              <p className="text-sm text-muted">{isOff(day, daySessions) ? 'Day off' : 'Nothing scheduled'}</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {daySessions.map((session) => {
                  const type = typeKey(session.type);
                  return (
                    <li
                      key={session.id}
                      className={`rounded-md border px-3 py-2 ${TYPE_STYLES[type] ?? ''} ${
                        conflictIds?.has(session.id) ? 'ring-2 ring-danger' : ''
                      }`}
                    >
                      <p className="flex justify-between gap-2 text-sm font-bold">
                        <span>{session.courseCode}</span>
                        <span className="tabular-nums">{timeRange(session)}</span>
                      </p>
                      {session.courseName && (
                        <p className="text-xs font-medium text-ink/80">{session.courseName}</p>
                      )}
                      <p className="text-xs text-ink/80">
                        {TYPE_LABEL[type] ?? session.type} {sessionGroupLabel(session)}, room {session.room}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

// Grid on medium screens and up, agenda list on phones.
export default function WeeklySchedule({ sessions, conflictIds, onSessionClick, offDays, showLegend = true }) {
  return (
    <div className="space-y-3">
      {showLegend && <ScheduleLegend />}
      <div className="hidden md:block print:block">
        <WeeklyGrid sessions={sessions} conflictIds={conflictIds} onSessionClick={onSessionClick} offDays={offDays} />
      </div>
      <div className="md:hidden print:hidden">
        <ScheduleAgenda sessions={sessions} conflictIds={conflictIds} offDays={offDays} />
      </div>
    </div>
  );
}

export function DaysOffSummary({ daysOff }) {
  const workweekOff = (daysOff ?? []).filter((day) => day !== 'Friday');
  return (
    <p className="text-sm text-muted">
      {workweekOff.length === 0
        ? 'No days off besides Friday.'
        : `Days off: ${workweekOff.join(', ')} (plus Friday).`}
    </p>
  );
}
