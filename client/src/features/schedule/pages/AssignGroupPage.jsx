import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useScheduleSession } from '../ScheduleSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../components/WeeklySchedule'
import {
  EmptyState,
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

// Req 30: place (or move) a normal student in a published tutorial.
// The tutorial decides their tutorials and labs; its group decides
// their lectures and days off.
export default function AssignGroupPage() {
  const { students } = useScheduleSession();

  const [studentId, setStudentId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [saveError, setSaveError] = useState(null);

  const normalStudents = students.filter((student) => student.studentType === 'Normal');
  const chosenStudent = normalStudents.find((item) => item.id === studentId) ?? null;

  // The term is not chosen by hand: it is the current term, the same one for every student,
  // which an administrator marks on the Academic terms page.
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

  // Only published tutorials can be assigned.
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
      <PageHeader
        title="Assign students"
        description="Place a normal student in a published tutorial for the current term. They get the tutorial’s sessions plus its group’s lectures."
      />

      <div className="grid gap-6 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="space-y-5 self-start rounded-lg border border-line bg-surface p-4">
          <Field label="Student" htmlFor="assign-student">
            <select id="assign-student" className={inputClass} value={studentId} onChange={chooseStudent}>
              <option value="">Choose a student</option>
              {normalStudents.map((item) => (
                <option key={item.id} value={item.id} disabled={item.accountStatus !== 'active'}>
                  {item.fullName} ({item.studentId})
                  {item.accountStatus !== 'active' ? ', inactive' : ''}
                </option>
              ))}
            </select>
          </Field>

          {student && (
            <dl className="grid grid-cols-2 gap-y-1 text-sm">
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
              <dd className="font-medium">{student.currentGroup ? placementLabel(student.currentGroup) : 'Nothing yet'}</dd>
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
                    <div key={group.id}>
                      <p className="mb-1.5 text-xs font-semibold text-muted">
                        Group {group.groupNumber}, days off{' '}
                        {group.daysOff.filter((day) => day !== 'Friday').join(', ') || 'none'}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {group.published.map((tutorial) => {
                          const active = templateId === tutorial.id;
                          const current = student.currentGroup === tutorial.studyGroup;
                          return (
                            <label
                              key={tutorial.id}
                              className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${
                                active ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand'
                              }`}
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
                              <span className="font-semibold">T{tutorial.studyGroup}</span>
                              {current && <span className="text-xs text-muted">current</span>}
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

          <button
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
          </button>
        </div>

        <section aria-labelledby="assign-preview-heading" className="min-w-0">
          <h2 id="assign-preview-heading" className="mb-3 text-lg font-bold">
            {chosen ? `${placementLabel(chosen.studyGroup)}: schedule` : 'Schedule preview'}
          </h2>

          {!chosen ? (
            <EmptyState title="No tutorial selected">
              Choose a student and a tutorial to preview the schedule they'll get.
            </EmptyState>
          ) : previewQuery.loading && !previewQuery.data ? (
            <LoadingBlock label="Loading preview" />
          ) : previewQuery.error ? (
            <ErrorNotice error={previewQuery.error} onRetry={previewQuery.reload} />
          ) : (
            <div className="space-y-3">
              <DaysOffSummary daysOff={daysOffFor(previewSessions)} />
              <WeeklySchedule sessions={previewSessions} />
            </div>
          )}
        </section>
      </div>
    </>
  );
}
