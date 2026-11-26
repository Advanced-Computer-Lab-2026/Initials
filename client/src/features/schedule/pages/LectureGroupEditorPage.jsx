import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import WeeklySchedule from '../components/WeeklySchedule'
import SlotOption from '../components/SlotOption'
import GroupSaveFeedback from '../components/GroupSaveFeedback'
import {
  EmptyState,
  ErrorNotice,
  Field,
  LoadingBlock,
  Notice,
  PageHeader,
  buttonPrimary,
  buttonQuiet,
  buttonSecondary,
  inputClass,
} from '../components/ui'
import { STUDY_DAYS, seasonForSemester, semesterFitsSeason, tutorialRange } from '../utils/groups'
import { findConflicts } from '../utils/time'
import '../GroupsWorkspace.css'

const EMPTY_FORM = { term: '', major: 'CS', semester: '', groupNumber: '' };

function parsePositive(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 ? number : null;
}

export default function LectureGroupEditorPage() {
  const { groupId } = useParams();
  const isEdit = Boolean(groupId);
  const navigate = useNavigate();
  const { termId, terms } = useScheduleSession();

  const [form, setForm] = useState({ ...EMPTY_FORM, term: termId });
  const [daysOff, setDaysOff] = useState(['Saturday']);
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [activeTab, setActiveTab] = useState(isEdit ? 'lectures' : 'details');
  const [activeCourse, setActiveCourse] = useState('');

  const existing = useApiQuery(isEdit ? `/lecture-groups/${groupId}` : null);
  const group = existing.data?.group;
  const tutorials = group?.tutorials ?? [];
  const hasTutorials = tutorials.length > 0;
  const hasPublished = tutorials.some((tutorial) => tutorial.isPublished);
  const readOnly = isEdit && hasPublished;

  useEffect(() => {
    if (!group) return;
    setForm({
      term: group.term.id,
      major: group.major,
      semester: String(group.semester),
      groupNumber: String(group.groupNumber),
    });
    setDaysOff(group.daysOff);
    setSelected(group.lectureSlots.map((slot) => slot.id));
  }, [group]);

  useEffect(() => {
    if (!isEdit && !form.term && termId) setForm((current) => ({ ...current, term: termId }));
  }, [isEdit, form.term, termId]);

  const semester = parsePositive(form.semester);
  const groupNumber = parsePositive(form.groupNumber);

  const offeringsQuery = useApiQuery(
    form.term && form.major && semester
      ? `/schedule-lookups/offerings?termId=${form.term}&major=${form.major}&semester=${semester}`
      : null,
  );

  const offerings = useMemo(
    () =>
      (offeringsQuery.data?.offerings ?? [])
        .filter((offering) => offering.requiredSessions.lecture > 0)
        .map((offering) => ({
          ...offering,
          lectures: offering.slots.filter(
            (slot) => slot.type === 'lecture' && groupNumber && slot.groupNumber === String(groupNumber),
          ),
        })),
    [offeringsQuery.data, groupNumber],
  );

  const unavailable = useMemo(
    () =>
      [...(offeringsQuery.data?.unavailableCourses ?? [])]
        .sort((first, second) => first.courseCode.localeCompare(second.courseCode)),
    [offeringsQuery.data],
  );

  const slotIndex = useMemo(() => {
    const index = new Map();
    for (const offering of offerings) {
      for (const slot of offering.lectures) index.set(slot.id, { slot, offering });
    }
    return index;
  }, [offerings]);

  useEffect(() => {
    if (!offeringsQuery.data) return;
    setSelected((current) => current.filter((id) => slotIndex.has(id)));
  }, [offeringsQuery.data, slotIndex]);

  const selectedIds = useMemo(() => new Set(selected), [selected]);

  const sessions = useMemo(
    () =>
      selected
        .map((id) => slotIndex.get(id))
        .filter(Boolean)
        .map(({ slot, offering }) => ({ ...slot, courseCode: offering.courseCode, courseName: offering.courseName })),
    [selected, slotIndex],
  );

  const conflicts = useMemo(() => findConflicts(sessions), [sessions]);

  const issues = useMemo(() => {
    const list = [];
    if (!form.term) list.push('Choose a term.');
    if (!semester) list.push('Enter a semester of 1 or more.');
    const chosenTerm = terms.find((item) => item.id === form.term);
    if (semester && chosenTerm && !semesterFitsSeason(semester, chosenTerm.season)) {
      list.push(`Semester ${semester} is taught in ${seasonForSemester(semester)}: choose a ${seasonForSemester(semester)} term or a summer round.`);
    }
    if (!groupNumber) list.push('Enter a group number of 1 or more.');
    if (daysOff.length >= STUDY_DAYS.length) list.push('Leave at least one study day.');
    if (sessions.length === 0) list.push('Select at least one lecture.');

    for (const offering of offerings) {
      const count = offering.lectures.filter((slot) => selectedIds.has(slot.id)).length;
      if (count > 0 && count !== offering.requiredSessions.lecture) {
        list.push(`${offering.courseCode}: choose ${offering.requiredSessions.lecture} lecture(s) (${count} selected).`);
      }
    }

    for (const session of sessions) {
      if (daysOff.includes(session.day)) {
        list.push(`${session.courseCode} lecture is on ${session.day}, which you marked as a day off.`);
      }
    }

    for (const [first, second] of conflicts.pairs) {
      list.push(`${first.courseCode} and ${second.courseCode} lectures overlap on ${first.day}.`);
    }
    return list;
  }, [form.term, terms, semester, groupNumber, daysOff, sessions, offerings, selectedIds, conflicts]);

  function updateField(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  function toggleDay(day) {
    setDaysOff((current) => (current.includes(day) ? current.filter((item) => item !== day) : [...current, day]));
  }

  function toggleSlot(offering, slot) {
    setSelected((current) => {
      if (current.includes(slot.id)) return current.filter((id) => id !== slot.id);
      const required = offering.requiredSessions.lecture;
      const sameCourse = current.filter((id) => slotIndex.get(id)?.offering.id === offering.id);
      const toDrop = sameCourse.length >= required ? sameCourse.slice(0, sameCourse.length - required + 1) : [];
      return [...current.filter((id) => !toDrop.includes(id)), slot.id];
    });
  }

  function selectAll() {
    const next = [];
    for (const offering of offerings) {
      const usable = offering.lectures.filter((slot) => !daysOff.includes(slot.day));
      next.push(...usable.slice(0, offering.requiredSessions.lecture).map((slot) => slot.id));
    }
    setSelected(next);
  }

  async function handleSave(event) {
    event.preventDefault();
    if (issues.length > 0 || readOnly) return;

    setSaving(true);
    setSaveError(null);

    const body = {
      term: form.term,
      major: form.major,
      semester,
      groupNumber,
      daysOff: STUDY_DAYS.filter((day) => daysOff.includes(day)),
      lectureSlots: selected,
    };

    try {
      const response = await api(isEdit ? `/lecture-groups/${groupId}` : '/lecture-groups', {
        method: isEdit ? 'PUT' : 'POST',
        body,
      });
      navigate('/coordinator/groups', {
        state: {
          notice: isEdit
            ? response.message
            : `Group ${groupNumber} created. Add its tutorials (${tutorialRange(groupNumber).from}–${tutorialRange(groupNumber).to}) next.`,
        },
      });
    } catch (requestError) {
      setSaveError(requestError);
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Delete group ${group.groupNumber}? This can't be undone.`)) return;
    try {
      await api(`/lecture-groups/${groupId}`, { method: 'DELETE' });
      navigate('/coordinator/groups', { state: { notice: `Group ${group.groupNumber} deleted.` } });
    } catch (requestError) {
      setSaveError(requestError);
    }
  }

  if (isEdit && existing.loading && !group) return <LoadingBlock label="Loading group" />;
  if (isEdit && existing.error) return <ErrorNotice error={existing.error} onRetry={existing.reload} />;

  const range = groupNumber ? tutorialRange(groupNumber) : null;
  const identityLocked = readOnly || hasTutorials;
  const shownCourse = offerings.find(offering => offering.id === activeCourse) ??
    offerings.find(offering => offering.lectures.some(slot => selectedIds.has(slot.id))) ?? offerings[0];
  const tabs = [{ id: 'details', label: 'Details & days off' }, { id: 'lectures', label: 'Lectures' }, { id: 'preview', label: 'Timetable' }];

  return (
    <form className="groups-workspace group-editor" onSubmit={handleSave} noValidate>
      <PageHeader
        title={isEdit ? `Group ${form.groupNumber}` : 'New group'}
        actions={
          <>
            {isEdit && !hasTutorials && (
              <button type="button" className={`${buttonSecondary} text-danger`} onClick={handleDelete}>
                Delete group
              </button>
            )}
            <Link to="/coordinator/groups" className={buttonSecondary}>
              Back to groups
            </Link>
          </>
        }
      />

      <div className="mb-6 space-y-3">
        {readOnly && (
          <Notice tone="info" title="This group has published tutorials">
            Unpublish all of its tutorials on the groups page before changing its lectures or days off.
          </Notice>
        )}
        {!readOnly && hasTutorials && (
          <Notice tone="info">
            Changes must remain compatible with this group's {tutorials.length} existing tutorial(s).
          </Notice>
        )}
      </div>

      <div className="group-editor-tabs" role="tablist" aria-label="Group editor">
        {tabs.map((tab, index) => <button key={tab.id} type="button" role="tab" id={`group-tab-${tab.id}`} aria-selected={activeTab === tab.id} aria-controls={`group-panel-${tab.id}`} tabIndex={activeTab === tab.id ? 0 : -1} onClick={() => setActiveTab(tab.id)} onKeyDown={event => {
          const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
          if (next === null) return;
          event.preventDefault(); setActiveTab(tabs[next].id); document.getElementById(`group-tab-${tabs[next].id}`)?.focus();
        }}>{tab.label}{tab.id === 'lectures' && <span>{sessions.length}</span>}</button>)}
      </div>
      <div role="tabpanel" id="group-panel-details" aria-labelledby="group-tab-details" hidden={activeTab !== 'details'}>
      <fieldset disabled={readOnly} className="group-editor-sections">
        <section aria-labelledby="group-details">
          <h2 id="group-details" className="mb-3 text-lg font-bold">
            Details
          </h2>
          <div className="grid gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Term" htmlFor="term" className="academic-period-field">
              <select id="term" className={inputClass} value={form.term} onChange={updateField('term')} disabled={identityLocked}>
                <option value="">Choose a term</option>
                {terms.map((term) => (
                  <option key={term.id} value={term.id}>
                    {term.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Major" htmlFor="major">
              <select id="major" className={inputClass} value={form.major} onChange={updateField('major')} disabled={identityLocked}>
                <option value="CS">CS</option>
                <option value="DMET">DMET</option>
              </select>
            </Field>
            <Field label="Semester" htmlFor="semester">
              <input
                id="semester"
                type="number"
                min="1"
                className={inputClass}
                value={form.semester}
                onChange={updateField('semester')}
                disabled={identityLocked}
              />
            </Field>
            <Field
              label="Group number"
              htmlFor="groupNumber"
              hint={range ? `Owns tutorials ${range.from}–${range.to}.` : 'Group 1 owns tutorials 1–10.'}
            >
              <input
                id="groupNumber"
                type="number"
                min="1"
                className={inputClass}
                value={form.groupNumber}
                onChange={updateField('groupNumber')}
                disabled={identityLocked}
              />
            </Field>
          </div>
        </section>

        <section aria-labelledby="days-off-heading" className="group-days-off">
          <h2 id="days-off-heading" className="mb-1 text-lg font-bold">
            Days off
          </h2>
          <p className="mb-3 text-sm text-muted">Shared by every tutorial in the group. Friday is always off.</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Days off">
            {STUDY_DAYS.map((day) => {
              const off = daysOff.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={off}
                  onClick={() => toggleDay(day)}
                  className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
                    off ? 'day-off border-ink/30 bg-paper text-ink' : 'border-line bg-surface text-muted hover:border-brand'
                  }`}
                >
                  {day}
                  <span className="ml-1.5 text-xs">{off ? 'off' : 'study'}</span>
                </button>
              );
            })}
          </div>
        </section>
      </fieldset>
      </div>
      <div role="tabpanel" id="group-panel-lectures" aria-labelledby="group-tab-lectures" hidden={activeTab !== 'lectures'}>
      <div className="group-editor-sections">
        <section aria-labelledby="lectures-heading" className="group-session-section">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="lectures-heading" className="text-lg font-bold">
                Lectures
              </h2>
              <p className="text-sm text-muted">{sessions.length} selected for group {groupNumber ?? '…'}</p>
            </div>
            {offerings.length > 0 && groupNumber && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={buttonSecondary} onClick={selectAll} disabled={readOnly}>
                  Use all group {groupNumber} lectures
                </button>
                <button type="button" className={buttonSecondary} onClick={() => setSelected([])} disabled={readOnly || selected.length === 0}>
                  Clear all
                </button>
              </div>
            )}
          </div>

          {!form.term || !semester || !groupNumber ? (
            <div className="group-session-empty"><EmptyState boxed={false} title="Choose the group details">
              Choose a term, major, semester and group number to see the lectures available.
            </EmptyState></div>
          ) : offeringsQuery.loading && !offeringsQuery.data ? (
            <LoadingBlock label="Loading courses" />
          ) : offeringsQuery.error ? (
            <ErrorNotice error={offeringsQuery.error} onRetry={offeringsQuery.reload} />
          ) : offerings.length === 0 ? (
            <div className="group-session-empty"><EmptyState boxed={false} title="No lecture sessions available">
              {unavailable.length > 0
                ? `None of the ${form.major} semester ${semester} courses has a published offering with lecture slots in this term. See what each one is missing below.`
                : `The course catalog has no ${form.major} semester ${semester} courses. An administrator adds them under Course catalog.`}
            </EmptyState></div>
          ) : (
            <>
            <label className="group-course-picker" htmlFor="group-course">
              <span className="field-label">Course</span>
              <select id="group-course" value={shownCourse?.id ?? ''} onChange={event => setActiveCourse(event.target.value)}>
                {offerings.map(offering => <option key={offering.id} value={offering.id}>{offering.courseCode} — {offering.courseName} ({offering.lectures.filter(slot => selectedIds.has(slot.id)).length}/{offering.requiredSessions.lecture} selected)</option>)}
              </select>
            </label>
            <div className="group-course-options">
              {offerings.filter(offering => offering.id === shownCourse?.id).map((offering) => {
                const chosen = offering.lectures.filter((slot) => selectedIds.has(slot.id)).length;
                return (
                  <article key={offering.id} className="rounded-lg border border-line bg-surface">
                    <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
                      <div>
                        <h3 className="text-sm font-bold">{offering.courseCode}</h3>
                        <p className="text-sm text-muted">{offering.courseName}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={`text-xs font-semibold ${
                            chosen === 0 ? 'text-muted' : chosen === offering.requiredSessions.lecture ? 'text-success' : 'text-danger'
                          }`}
                        >
                          {chosen === 0 ? 'Not included' : chosen === offering.requiredSessions.lecture ? 'Included' : 'Incomplete'}
                        </span>
                        {chosen > 0 && !readOnly && (
                          <button
                            type="button"
                            className={buttonQuiet}
                            onClick={() =>
                              setSelected((current) => current.filter((id) => slotIndex.get(id)?.offering.id !== offering.id))
                            }
                          >
                            Remove course
                          </button>
                        )}
                      </div>
                    </header>
                    <div className="px-4 py-3">
                      <p className="mb-2 text-xs font-semibold text-muted">
                        Lecture, choose {offering.requiredSessions.lecture}
                      </p>
                      {offering.lectures.length === 0 ? (
                        <div className="group-session-empty"><strong>No lecture sessions available</strong><span>Group {groupNumber} · {offering.courseCode}</span></div>
                      ) : (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {offering.lectures.map((slot) => (
                            <SlotOption
                              key={slot.id}
                              slot={slot}
                              selected={selectedIds.has(slot.id)}
                              blockedReason={daysOff.includes(slot.day) ? `${slot.day} is a day off` : null}
                              readOnly={readOnly}
                              onToggle={() => toggleSlot(offering, slot)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            </>
          )}

          {unavailable.length > 0 && (
            <details className="group-unavailable">
              <summary>Unavailable courses ({unavailable.length})</summary>
              <ul className="divide-y divide-line">
                {unavailable.map((course) => (
                  <li key={course.courseCode} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                    <span>
                      <span className="font-semibold">{course.courseCode}</span>{' '}
                      <span className="text-muted">{course.courseName}</span>
                    </span>
                    <span className="text-muted">{course.reason}</span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-line px-4 py-3 text-xs text-muted">
                An administrator creates the offering, adds its slots and publishes it under Course offerings.
              </p>
            </details>
          )}
        </section>
      </div>
      </div>
      <div role="tabpanel" id="group-panel-preview" aria-labelledby="group-tab-preview" hidden={activeTab !== 'preview'} className="group-timetable-panel">
        <WeeklySchedule compactEmptyDays sessions={sessions} conflictIds={conflicts.ids} offDays={[...daysOff, 'Friday']} />
      </div>

      {!readOnly && (
        <div className="group-save-bar">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 flex-1 text-sm" aria-live="polite">
              <GroupSaveFeedback issues={issues} error={saveError}>Ready to save · {sessions.length} {sessions.length === 1 ? 'lecture' : 'lectures'}, no clashes.</GroupSaveFeedback>
            </div>
            <button type="submit" className={buttonPrimary} disabled={saving || issues.length > 0}>
              {saving ? 'Saving…' : isEdit ? 'Save group' : 'Create group'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
