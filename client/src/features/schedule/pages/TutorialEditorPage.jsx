import { useEffect, useMemo, useState } from 'react'
import '../GroupsWorkspace.css'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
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
  buttonSecondary,
  inputClass,
} from '../components/ui'
import { TYPE_LABEL, findConflicts } from '../utils/time'

const OWN_TYPES = ['tutorial', 'lab'];

export default function TutorialEditorPage() {
  const params = useParams();
  const isEdit = Boolean(params.templateId);
  const navigate = useNavigate();

  const [tutorialNumber, setTutorialNumber] = useState('');
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [unpublishing, setUnpublishing] = useState(false);
  const [activeTab, setActiveTab] = useState('sessions');
  const [activeCourse, setActiveCourse] = useState('');

  const existing = useApiQuery(isEdit ? `/schedule-templates/${params.templateId}` : null);
  const template = existing.data?.template;
  const groupId = isEdit ? template?.lectureGroup : params.groupId;
  const readOnly = Boolean(isEdit && template?.isPublished);

  const groupQuery = useApiQuery(groupId ? `/lecture-groups/${groupId}` : null);
  const group = groupQuery.data?.group;

  useEffect(() => {
    if (!template) return;
    setTutorialNumber(template.studyGroup);
    setSelected(
      template.slots
        .filter((slot) => String(slot.type).toLowerCase() !== 'lecture')
        .map((slot) => slot._id),
    );
  }, [template]);

  const offeringsQuery = useApiQuery(
    group
      ? `/schedule-lookups/offerings?termId=${group.term.id}&major=${group.major}&semester=${group.semester}`
      : null,
  );

  const daysOff = useMemo(() => group?.daysOff ?? [], [group]);
  const lectureSessions = useMemo(() => group?.lectureSlots ?? [], [group]);

  const offerings = useMemo(() => {
    const groupOfferings = new Set(lectureSessions.map((slot) => String(slot.courseOfferingId)));
    return (offeringsQuery.data?.offerings ?? [])
      .filter((offering) => groupOfferings.has(String(offering.id)) || offering.requiredSessions.lecture === 0)
      .map((offering) => ({
        ...offering,
        required: groupOfferings.has(String(offering.id)),
        lectures: lectureSessions.filter((slot) => String(slot.courseOfferingId) === String(offering.id)),
        own: offering.slots.filter(
          (slot) => OWN_TYPES.includes(slot.type) && slot.groupNumber === String(tutorialNumber),
        ),
      }));
  }, [offeringsQuery.data, lectureSessions, tutorialNumber]);

  const slotIndex = useMemo(() => {
    const index = new Map();
    for (const offering of offerings) {
      for (const slot of offering.own) index.set(slot.id, { slot, offering });
    }
    return index;
  }, [offerings]);

  const selectedIds = useMemo(() => new Set(selected), [selected]);

  const numberOptions = useMemo(() => {
    if (!group) return [];
    const taken = new Set(group.tutorials.map((tutorial) => tutorial.studyGroup));
    const options = [];
    for (let number = group.tutorialRange.from; number <= group.tutorialRange.to; number++) {
      const value = String(number);
      if (!taken.has(value) || value === template?.studyGroup) options.push(value);
    }
    return options;
  }, [group, template]);

  const sessions = useMemo(
    () => [
      ...lectureSessions,
      ...selected
        .map((id) => slotIndex.get(id))
        .filter(Boolean)
        .map(({ slot, offering }) => ({ ...slot, courseCode: offering.courseCode, courseName: offering.courseName })),
    ],
    [lectureSessions, selected, slotIndex],
  );

  const conflicts = useMemo(() => findConflicts(sessions), [sessions]);

  const issues = useMemo(() => {
    const list = [];
    if (!tutorialNumber) list.push('Choose a tutorial number.');

    for (const offering of offerings) {
      const chosen = offering.own.filter((slot) => selectedIds.has(slot.id));
      if (!offering.required && chosen.length === 0) continue;

      for (const type of OWN_TYPES) {
        const required = offering.requiredSessions[type];
        const count = chosen.filter((slot) => slot.type === type).length;
        if (count !== required) {
          const options = offering.own.filter(slot => slot.type === type);
          list.push(options.length === 0
            ? `${offering.courseCode}: no ${type} sessions are available for tutorial ${tutorialNumber}. Ask an administrator to add them in Course offerings.`
            : `${offering.courseCode}: select ${required} ${type} ${required === 1 ? 'session' : 'sessions'}. ${count} selected.`);
        }
      }
      for (const slot of chosen) {
        if (daysOff.includes(slot.day)) {
          list.push(`${offering.courseCode} ${slot.type} is on ${slot.day}, a day off for this group.`);
        }
      }
    }

    for (const [first, second] of conflicts.pairs) {
      list.push(
        `${first.courseCode} ${TYPE_LABEL[first.type].toLowerCase()} and ${second.courseCode} ${TYPE_LABEL[
          second.type
        ].toLowerCase()} overlap on ${first.day}. Choose a different session.`,
      );
    }
    return list;
  }, [tutorialNumber, offerings, selectedIds, daysOff, conflicts]);

  function changeNumber(event) {
    setTutorialNumber(event.target.value);
    setSelected([]);
  }

  function toggleSlot(offering, slot) {
    setSelected((current) => {
      if (current.includes(slot.id)) return current.filter((id) => id !== slot.id);
      const required = offering.requiredSessions[slot.type];
      const sameType = current.filter((id) => {
        const entry = slotIndex.get(id);
        return entry?.offering.id === offering.id && entry.slot.type === slot.type;
      });
      const toDrop = sameType.length >= required ? sameType.slice(0, sameType.length - required + 1) : [];
      return [...current.filter((id) => !toDrop.includes(id)), slot.id];
    });
  }

  function fillTutorial() {
    const next = [];
    for (const offering of offerings) {
      if (!offering.required) continue;
      for (const type of OWN_TYPES) {
        const usable = offering.own.filter((slot) => slot.type === type && !daysOff.includes(slot.day));
        next.push(...usable.slice(0, offering.requiredSessions[type]).map((slot) => slot.id));
      }
    }
    setSelected(next);
  }

  async function handleSave(event) {
    event.preventDefault();
    if (issues.length > 0 || readOnly || !group) return;

    setSaving(true);
    setSaveError(null);

    try {
      await api(isEdit ? `/schedule-templates/${params.templateId}` : '/schedule-templates', {
        method: isEdit ? 'PUT' : 'POST',
        body: { lectureGroup: group.id, studyGroup: tutorialNumber, slots: selected },
      });
      navigate('/coordinator/groups', {
        state: {
          notice: `Tutorial ${tutorialNumber} (group ${group.groupNumber}) saved as a draft. Publish it so students can be placed in it.`,
        },
      });
    } catch (requestError) {
      setSaveError(requestError);
      setSaving(false);
    }
  }

  async function handleUnpublish() {
    setUnpublishing(true);
    setSaveError(null);
    try {
      await api(`/schedule-templates/${params.templateId}/unpublish`, { method: 'PATCH' });
      existing.reload();
    } catch (requestError) {
      setSaveError(requestError);
    } finally {
      setUnpublishing(false);
    }
  }

  if (isEdit && existing.error) return <ErrorNotice error={existing.error} onRetry={existing.reload} />;
  if (isEdit && template && !template.lectureGroup) {
    return (
      <EmptyState title="This tutorial has no group">
        It was created before groups existed. Rerun the seed or recreate it under a group.
      </EmptyState>
    );
  }
  if (groupQuery.error) return <ErrorNotice error={groupQuery.error} onRetry={groupQuery.reload} />;
  if (!group) return <LoadingBlock label="Loading tutorial" />;

  const workweekOff = daysOff.filter((day) => day !== 'Friday');
  const shownCourse = offerings.find(offering => offering.id === activeCourse) ?? offerings[0];

  return (
    <form className="groups-workspace group-editor tutorial-editor" onSubmit={handleSave} noValidate>
      <PageHeader
        title={isEdit ? `Tutorial ${tutorialNumber}` : `New tutorial in group ${group.groupNumber}`}
        description={`${group.major} · Semester ${group.semester} · ${group.term.name}`}
        actions={
          <Link to="/coordinator/groups" className={buttonSecondary}>
            Back to groups
          </Link>
        }
      />

      {readOnly && (
        <div className="mb-6">
          <Notice
            tone="info"
            title="This tutorial is published"
            action={
              <button type="button" className={buttonSecondary} onClick={handleUnpublish} disabled={unpublishing}>
                {unpublishing ? 'Unpublishing…' : 'Unpublish to edit'}
              </button>
            }
          >
            Published tutorials can't be changed. Students already placed in it keep their current schedule.
          </Notice>
        </div>
      )}

      <div className="group-editor-sections">
        <section aria-labelledby="tutorial-details" className="group-tutorial-details">
          <h2 id="tutorial-details" className="sr-only">
            Details
          </h2>
          <Field label="Tutorial number" htmlFor="tutorialNumber">
            <select id="tutorialNumber" className={inputClass} value={tutorialNumber} onChange={changeNumber} disabled={readOnly}>
              <option value="">Choose a tutorial</option>
              {numberOptions.map((number) => (
                <option key={number} value={number}>
                  Tutorial {number}
                </option>
              ))}
            </select>
          </Field>
          <div className="text-sm">
            <p className="mb-1 font-medium">From group {group.groupNumber}</p>
            <p className="text-muted">
              {lectureSessions.length} shared {lectureSessions.length === 1 ? 'lecture' : 'lectures'}. Days off:{' '}
              {workweekOff.length ? `${workweekOff.join(', ')} and Friday` : 'Friday only'}.{' '}
              <Link to={`/coordinator/groups/${group.id}/edit`} className="font-medium text-brand underline">
                Change in the group
              </Link>
            </p>
          </div>
        </section>
      </div>
      <div className="group-editor-tabs" role="tablist" aria-label="Tutorial editor">
        {['sessions', 'timetable'].map((tab, index) => <button key={tab} type="button" role="tab" id={`tutorial-tab-${tab}`} aria-selected={activeTab === tab} aria-controls={`tutorial-panel-${tab}`} tabIndex={activeTab === tab ? 0 : -1} onClick={() => setActiveTab(tab)} onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? 'sessions' : event.key === 'End' ? 'timetable' : index === 0 ? 'timetable' : 'sessions';
          setActiveTab(next); document.getElementById(`tutorial-tab-${next}`)?.focus();
        }}>{tab === 'sessions' ? 'Tutorial & lab sessions' : 'Timetable'}</button>)}
      </div>
      <div role="tabpanel" id="tutorial-panel-sessions" aria-labelledby="tutorial-tab-sessions" hidden={activeTab !== 'sessions'}>
        <section aria-labelledby="own-sessions" className="group-session-section">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="own-sessions" className="text-lg font-bold">
                Sessions for tutorial {tutorialNumber || '…'}
              </h2>
            </div>
            {tutorialNumber && offerings.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={buttonSecondary} onClick={fillTutorial} disabled={readOnly}>
                  Select required sessions
                </button>
                <button type="button" className={buttonSecondary} onClick={() => setSelected([])} disabled={readOnly || selected.length === 0}>
                  Clear all
                </button>
              </div>
            )}
          </div>

          {!tutorialNumber ? (
            <div className="group-session-empty"><EmptyState boxed={false} title="Choose a tutorial number">Available sessions will appear here.</EmptyState></div>
          ) : offeringsQuery.loading && !offeringsQuery.data ? (
            <LoadingBlock label="Loading sessions" />
          ) : offeringsQuery.error ? (
            <ErrorNotice error={offeringsQuery.error} onRetry={offeringsQuery.reload} />
          ) : offerings.length === 0 ? (
            <div className="group-session-empty"><EmptyState boxed={false} title="No sessions available">Check the group's lectures and published course offerings.</EmptyState></div>
          ) : (
            <>
            <label className="group-course-picker" htmlFor="tutorial-course"><span className="field-label">Course</span>
              <select id="tutorial-course" value={shownCourse?.id ?? ''} onChange={event => setActiveCourse(event.target.value)}>
                {offerings.map(offering => <option key={offering.id} value={offering.id}>{offering.courseCode} — {offering.courseName}{offering.required ? '' : ' (optional)'}</option>)}
              </select>
            </label>
            <div className="group-course-options">
              {offerings.filter(offering => offering.id === shownCourse?.id).map((offering) => {
                const chosen = offering.own.filter((slot) => selectedIds.has(slot.id));
                const complete = OWN_TYPES.every(
                  (type) => chosen.filter((slot) => slot.type === type).length === offering.requiredSessions[type],
                );
                const status =
                  !offering.required && chosen.length === 0
                    ? { text: 'Optional', className: 'text-muted' }
                    : complete
                      ? { text: 'Complete', className: 'text-success' }
                      : { text: 'Sessions needed', className: 'text-brand' };

                return (
                  <article key={offering.id} className="rounded-lg border border-line bg-surface">
                    <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
                      <div>
                        <h3 className="text-sm font-bold">{offering.courseCode}</h3>
                        <p className="text-sm text-muted">{offering.courseName}</p>
                      </div>
                      <span className={`text-xs font-semibold ${status.className}`}>{status.text}</span>
                    </header>

                    <div className="space-y-4 px-4 py-3">
                      {offering.lectures.length > 0 && (
                        <div>
                          <p className="mb-2 text-xs font-semibold text-muted">Lecture, from group {group.groupNumber}</p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {offering.lectures.map((slot) => (
                              <SlotOption key={slot.id} slot={slot} selected readOnly onToggle={() => {}} />
                            ))}
                          </div>
                        </div>
                      )}

                      {OWN_TYPES.filter((type) => offering.requiredSessions[type] > 0).map((type) => {
                        const options = offering.own.filter((slot) => slot.type === type);
                        return (
                          <fieldset key={type}>
                            <legend className="mb-2 text-xs font-semibold text-muted">
                              {TYPE_LABEL[type]} sessions · {chosen.filter(slot => slot.type === type).length} of {offering.requiredSessions[type]} selected
                            </legend>
                            {options.length === 0 ? (
                              <div className="group-session-empty"><strong>No {type} sessions available</strong><span>Tutorial {tutorialNumber} · {offering.courseCode}</span></div>
                            ) : (
                              <div className="grid gap-2 sm:grid-cols-2">
                                {options.map((slot) => (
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
                          </fieldset>
                        );
                      })}
                      {OWN_TYPES.every(type => offering.requiredSessions[type] === 0) && <div className="group-session-empty"><strong>No tutorial or lab sessions required</strong><span>This course uses the group's shared lectures.</span></div>}
                    </div>
                  </article>
                );
              })}
            </div>
            </>
          )}
        </section>
      </div>
      <div role="tabpanel" id="tutorial-panel-timetable" aria-labelledby="tutorial-tab-timetable" hidden={activeTab !== 'timetable'} className="group-timetable-panel">
        <WeeklySchedule compactEmptyDays sessions={sessions} conflictIds={conflicts.ids} offDays={[...daysOff, 'Friday']} />
      </div>

      {!readOnly && (
        <div className="group-save-bar">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 flex-1 text-sm" aria-live="polite">
              <GroupSaveFeedback issues={issues} error={saveError}>Ready to save · {sessions.length} sessions, no clashes.</GroupSaveFeedback>
            </div>
            <button type="submit" className={buttonPrimary} disabled={saving || issues.length > 0}>
              {saving ? 'Saving…' : isEdit ? 'Save tutorial' : 'Create tutorial'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
