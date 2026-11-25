import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../components/WeeklySchedule'
import {
  ErrorNotice,
  Field,
  LoadingBlock,
  Notice,
  PageHeader,
  buttonPrimary,
  inputClass,
} from '../components/ui'
import { groupForTutorial, placementLabel } from '../utils/groups'
import { daysOffFor, slotToSession } from '../utils/time'
import Icon from '../../../components/Icon'
import './AssignGroupPage.css'

export default function AssignGroupPage({ fixedStudent, onSaved }) {
  const { students } = useScheduleSession();

  const [selectedStudentId, setStudentId] = useState('');
  const studentId = fixedStudent?.id ?? selectedStudentId;
  const [templateId, setTemplateId] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [saveError, setSaveError] = useState(null);

  const normalStudents = students.filter((student) => student.studentType === 'Normal');
  const chosenStudent = fixedStudent ?? normalStudents.find((item) => item.id === studentId) ?? null;

  const currentTerm = useApiQuery(studentId ? `/schedule-lookups/students/${studentId}/current-term` : null);
  const termReady = Boolean(studentId) && !currentTerm.loading && !currentTerm.error;
  const term = termReady ? (currentTerm.data?.term ?? null) : null;
  const termId = term?.id ?? '';
  const scheduleSemester = currentTerm.data?.semester ?? chosenStudent?.currentSemester;
  const student = chosenStudent
    ? { ...chosenStudent, currentGroup: termReady ? (currentTerm.data?.currentGroup ?? null) : null }
    : null;

  const groupsQuery = useApiQuery(
    student && termId
      ? `/lecture-groups?termId=${termId}&major=${student.major}&semester=${scheduleSemester}`
      : null,
  );
  const groups = groupsQuery.data?.groups ?? [];

  const groupsWithTutorials = groups
    .map((group) => ({ ...group, published: group.tutorials.filter((tutorial) => tutorial.isPublished) }))
    .filter((group) => group.published.length > 0);

  const chosenGroup = groupsWithTutorials.find((group) => group.published.some((tutorial) => tutorial.id === templateId));
  const chosen = chosenGroup?.published.find((tutorial) => tutorial.id === templateId) ?? null;

  const previewQuery = useApiQuery(chosen ? `/schedule-templates/${chosen.id}` : null);
  const previewSessions = useMemo(
    () => (previewQuery.data?.template?.slots ?? []).map(slotToSession),
    [previewQuery.data],
  );

  function chooseStudent(event) {
    setStudentId(event.target.value);
    setTemplateId('');
    setResult(null);
    setSaveError(null);
  }

  async function handleAssign() {
    if (!student || !chosen) return;

    setSaving(true);
    setSaveError(null);
    setResult(null);

    try {
      const response = await api(`/students/${student.id}/assign-schedule-group`, {
        method: 'POST',
        body: { term: termId, studyGroup: chosen.studyGroup },
      });
      setResult(
        student.currentGroup
          ? `${student.fullName} moved from tutorial ${student.currentGroup} to tutorial ${chosen.studyGroup}.`
          : `${student.fullName} placed in ${placementLabel(chosen.studyGroup).toLowerCase()}. ${
              response.schedule?.totalCreditHours ?? ''
            } credit hours registered.`,
      );
      currentTerm.reload();
      onSaved?.();
    } catch (requestError) {
      setSaveError(requestError);
    } finally {
      setSaving(false);
    }
  }

  const isCurrent = chosen && student?.currentGroup === chosen.studyGroup;
  const movingGroups =
    chosen && student?.currentGroup && groupForTutorial(student.currentGroup) !== groupForTutorial(chosen.studyGroup);

  return (
    <>
      {!fixedStudent && <PageHeader
        title="Assign students"
        description="Choose a student and tutorial, then review their schedule."
      />}

      <div className="tutorial-assignment">
        <div className="assignment-choices">
          <header className="assignment-heading"><Icon name="assign" /><div><h2>Choose a tutorial</h2><p>Published schedules for this student</p></div></header>
          {!fixedStudent && <Field label="Student" htmlFor="assign-student">
            <select id="assign-student" className={inputClass} value={studentId} onChange={chooseStudent}>
              <option value="">Choose a student</option>
              {normalStudents.map((item) => (
                <option key={item.id} value={item.id} disabled={item.accountStatus !== 'active'}>
                  {item.fullName} ({item.studentId})
                  {item.accountStatus !== 'active' ? ', inactive' : ''}
                </option>
              ))}
            </select>
          </Field>}

          {student && (
            <dl className="assignment-summary">
              <dt className="text-muted">Major</dt>
              <dd className="font-medium">{student.major}</dd>
              <dt className="text-muted">Semester</dt>
              <dd className="font-medium">{student.currentSemester}</dd>
              {scheduleSemester !== student.currentSemester && <>
                <dt className="text-muted">Coursework plan</dt>
                <dd className="font-medium">Semester {scheduleSemester} courses (project deferred to semester 10)</dd>
              </>}
              <dt className="text-muted">Term</dt>
              <dd className="font-medium">{currentTerm.loading ? 'Loading…' : term ? term.name : 'None yet'}</dd>
              <dt className="text-muted">Currently in</dt>
                <dd className="font-medium">{student.currentGroup ? placementLabel(student.currentGroup) : 'Not assigned'}</dd>
            </dl>
          )}

          {student && currentTerm.error && <ErrorNotice error={currentTerm.error} onRetry={currentTerm.reload} />}
          {student && termReady && !term && (
            <Notice tone="info">
              No academic term is marked as current yet. An administrator needs to set one on the Academic terms page.
            </Notice>
          )}

          {student && term && (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Tutorial</legend>
              {groupsQuery.loading && !groupsQuery.data ? (
                <p className="text-sm text-muted">Loading tutorials…</p>
              ) : groupsQuery.error ? (
                <ErrorNotice error={groupsQuery.error} onRetry={groupsQuery.reload} />
              ) : groupsWithTutorials.length === 0 ? (
                <p className="text-sm text-muted">
                  No published tutorials for {student.major} semester {scheduleSemester}.{' '}
                  <Link to="/coordinator/groups" className="font-medium text-brand underline">
                    Manage groups
                  </Link>
                </p>
              ) : (
                <div className="space-y-4">
                  {groupsWithTutorials.map((group) => (
                    <div key={group.id} className="assignment-group">
                      <header><strong>Group {group.groupNumber}</strong><span>Days off: {[...group.daysOff.filter(day => day !== 'Friday'), 'Friday'].join(', ')}</span></header>
                      <div className="assignment-tutorial-options">
                        {group.published.map((tutorial) => {
                          const active = templateId === tutorial.id;
                          const current = student.currentGroup === tutorial.studyGroup;
                          return (
                            <label
                              key={tutorial.id}
                              className={`assignment-tutorial${active ? ' is-selected' : ''}${current ? ' is-current' : ''}`}
                            >
                              <input
                                type="radio"
                                name="tutorial"
                                className="accent-brand"
                                checked={active}
                                onChange={() => {
                                  setTemplateId(tutorial.id);
                                  setResult(null);
                                  setSaveError(null);
                                }}
                              />
                              <span className="font-semibold">Tutorial {tutorial.studyGroup}</span>
                              {current ? <span className="assignment-current-label">Current</span> : active ? <Icon name="check" /> : null}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </fieldset>
          )}

          {movingGroups && (
            <Notice tone="info">
              This moves {student.fullName} to a different group, so their lectures and days off change too.
            </Notice>
          )}
          {result && <Notice tone="success">{result}</Notice>}
          {saveError && <ErrorNotice error={saveError} />}

          {chosen && <button
            type="button"
            className={`${buttonPrimary} w-full`}
            disabled={!chosen || saving || isCurrent}
            onClick={handleAssign}
          >
            {saving
              ? 'Saving…'
              : isCurrent
                ? `Already in tutorial ${chosen.studyGroup}`
                : chosen && student?.currentGroup
                  ? `Move to tutorial ${chosen.studyGroup}`
                  : chosen
                    ? `Place in tutorial ${chosen.studyGroup}`
                    : 'Choose a tutorial'}
          </button>}
        </div>

        <section aria-labelledby="assign-preview-heading" className="assignment-preview">
          <header className="assignment-heading"><Icon name="calendar" /><div><h2 id="assign-preview-heading">
            {chosen ? `${placementLabel(chosen.studyGroup)}: schedule` : 'Schedule preview'}
          </h2><p>{chosen ? 'Review the sessions before confirming assignment' : 'Choose a tutorial to see its weekly timetable'}</p></div></header>

          {!chosen ? <div className="assignment-preview-empty"><Icon name="calendar" /><strong>No tutorial selected</strong><span>Select a published tutorial to preview its courses and times.</span><div className="assignment-session-key"><span>Lectures</span><span>Tutorials</span><span>Labs</span></div></div> : previewQuery.loading && !previewQuery.data ? (
            <LoadingBlock label="Loading preview" />
          ) : previewQuery.error ? (
            <ErrorNotice error={previewQuery.error} onRetry={previewQuery.reload} />
          ) : (
            <div className="space-y-3">
              <DaysOffSummary daysOff={daysOffFor(previewSessions)} />
              <WeeklySchedule compactEmptyDays sessions={previewSessions} />
            </div>
          )}
        </section>
      </div>
    </>
  );
}
