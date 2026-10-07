import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api'
import { useDevSession } from '../DevSessionContext'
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
import { daysOffFor, slotToSession } from '../utils/time'

// Req 30: assign or reassign a normal student to a standard schedule group.
export default function AssignGroupPage() {
  const { termId, term, students, reloadStudents } = useDevSession();

  const [studentId, setStudentId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [saveError, setSaveError] = useState(null);

  const normalStudents = students.filter((student) => student.studentType === 'Normal');
  const student = normalStudents.find((item) => item.id === studentId) ?? null;

  const templatesQuery = useApiQuery(
    student && termId
      ? `/schedule-templates?termId=${termId}&major=${student.major}&semester=${student.currentSemester}&isPublished=true`
      : null,
  );
  const templates = templatesQuery.data?.templates ?? [];
  const chosen = templates.find((template) => template.id === templateId) ?? null;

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
          ? `${student.fullName} moved from group ${student.currentGroup} to group ${chosen.studyGroup}.`
          : `${student.fullName} assigned to group ${chosen.studyGroup}. ${response.schedule?.totalCreditHours ?? ''} credit hours registered.`,
      );
      reloadStudents();
    } catch (requestError) {
      setSaveError(requestError);
    } finally {
      setSaving(false);
    }
  }

  const isCurrent = chosen && student?.currentGroup === chosen.studyGroup;

  return (
    <>
      <PageHeader
        title="Assign schedule groups"
        description={`Place a normal student in a published group for ${term?.name ?? 'the selected term'}. Their schedule is built from that group's template.`}
      />

      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="space-y-5 self-start rounded-lg border border-line bg-white p-4">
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
              <dt className="text-muted">Current group</dt>
              <dd className="font-medium">{student.currentGroup ?? 'None yet'}</dd>
            </dl>
          )}

          {student && (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Group</legend>
              {templatesQuery.loading && !templatesQuery.data ? (
                <p className="text-sm text-muted">Loading groups…</p>
              ) : templatesQuery.error ? (
                <ErrorNotice error={templatesQuery.error} onRetry={templatesQuery.reload} />
              ) : templates.length === 0 ? (
                <p className="text-sm text-muted">
                  No published template for {student.major} semester {student.currentSemester}.{' '}
                  <Link to="/coordinator/templates" className="font-medium text-brand underline">
                    Manage templates
                  </Link>
                </p>
              ) : (
                <div className="space-y-2">
                  {templates.map((template) => (
                    <label
                      key={template.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 text-sm ${
                        templateId === template.id ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand'
                      }`}
                    >
                      <input
                        type="radio"
                        name="group"
                        className="mt-1 accent-brand"
                        checked={templateId === template.id}
                        onChange={() => {
                          setTemplateId(template.id);
                          setResult(null);
                          setSaveError(null);
                        }}
                      />
                      <span>
                        <span className="block font-semibold">
                          Group {template.studyGroup}
                          {student.currentGroup === template.studyGroup && (
                            <span className="ml-2 text-xs font-medium text-muted">current</span>
                          )}
                        </span>
                        <span className="block text-xs text-muted">{template.courseCodes.join(', ')}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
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
                ? `Already in group ${chosen.studyGroup}`
                : chosen && student?.currentGroup
                  ? `Move to group ${chosen.studyGroup}`
                  : chosen
                    ? `Assign to group ${chosen.studyGroup}`
                    : 'Choose a group'}
          </button>
        </div>

        <section aria-labelledby="assign-preview-heading" className="min-w-0">
          <h2 id="assign-preview-heading" className="mb-3 text-lg font-bold">
            {chosen ? `Group ${chosen.studyGroup} schedule` : 'Schedule preview'}
          </h2>

          {!chosen ? (
            <EmptyState title="No group selected">
              Choose a student and a group to preview the schedule they'll get.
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
