import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api'
import { useDevSession } from '../DevSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import WeeklySchedule from '../components/WeeklySchedule'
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
import { SESSION_TYPES, TYPE_LABEL, findConflicts } from '../utils/time'

const OPTION_SELECTED = {
  lecture: 'border-lecture bg-lecture-soft ring-1 ring-lecture',
  tutorial: 'border-tutorial bg-tutorial-soft ring-1 ring-tutorial',
  lab: 'border-lab bg-lab-soft ring-1 ring-lab',
};

const EMPTY_FORM = { term: '', major: 'CS', semester: '', studyGroup: '' };

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function OfferingCard({ offering, selectedIds, onToggle, onClear, disabled }) {
  const chosen = offering.slots.filter((slot) => selectedIds.has(slot.id));
  const types = SESSION_TYPES.filter((type) => offering.requiredSessions[type] > 0);
  const complete = types.every(
    (type) => chosen.filter((slot) => slot.type === type).length === offering.requiredSessions[type],
  );

  let status = { text: 'Not included', className: 'text-muted' };
  if (chosen.length > 0) {
    status = complete
      ? { text: 'Complete', className: 'text-success' }
      : { text: 'Incomplete', className: 'text-danger' };
  }

  return (
    <article className="rounded-lg border border-line bg-white">
      <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h3 className="text-sm font-bold text-ink">{offering.courseCode}</h3>
          <p className="text-sm text-muted">
            {offering.courseName}, {offering.creditHours} credit hours
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={`text-xs font-semibold ${status.className}`}>{status.text}</span>
          {chosen.length > 0 && !disabled && (
            <button type="button" className={buttonQuiet} onClick={() => onClear(offering)}>
              Remove course
            </button>
          )}
        </div>
      </header>

      <div className="space-y-4 px-4 py-3">
        {offering.slots.length === 0 && (
          <p className="text-sm text-muted">No sessions have been created for this course yet.</p>
        )}

        {offering.slots.length > 0 &&
          types.map((type) => {
            const options = offering.slots.filter((slot) => slot.type === type);
            const required = offering.requiredSessions[type];

            return (
              <fieldset key={type}>
                <legend className="mb-2 text-xs font-semibold text-muted">
                  {TYPE_LABEL[type]}, choose {required}
                </legend>

                {options.length === 0 ? (
                  <p className="text-sm text-danger">No {TYPE_LABEL[type].toLowerCase()} sessions exist for this course.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {options.map((slot) => {
                      const isSelected = selectedIds.has(slot.id);
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          aria-pressed={isSelected}
                          disabled={disabled}
                          onClick={() => onToggle(offering, slot)}
                          className={`rounded-md border px-3 py-2 text-left text-sm disabled:cursor-not-allowed ${
                            isSelected ? OPTION_SELECTED[type] : 'border-line bg-white hover:border-brand'
                          }`}
                        >
                          <span className="flex justify-between gap-2">
                            <span className="font-semibold">Group {slot.groupNumber}</span>
                            <span className="tabular-nums text-muted">
                              {slot.day.slice(0, 3)} {slot.startTime}–{slot.endTime}
                            </span>
                          </span>
                          <span className="block text-xs text-muted">Room {slot.room}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </fieldset>
            );
          })}
      </div>
    </article>
  );
}

// Req 28 (create) and Req 29 (update) a standard schedule template.
export default function TemplateEditorPage() {
  const { templateId } = useParams();
  const isEdit = Boolean(templateId);
  const navigate = useNavigate();
  const { termId, terms } = useDevSession();

  const [form, setForm] = useState({ ...EMPTY_FORM, term: termId });
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [unpublishing, setUnpublishing] = useState(false);

  // Edit mode: load the existing template.
  const existing = useApiQuery(isEdit ? `/schedule-templates/${templateId}` : null);
  const template = existing.data?.template;
  const readOnly = Boolean(isEdit && template?.isPublished);

  useEffect(() => {
    if (!template) return;
    setForm({
      term: template.term?._id ?? '',
      major: template.major,
      semester: String(template.semester),
      studyGroup: template.studyGroup,
    });
    setSelected(template.slots.map((slot) => slot._id));
  }, [template]);

  // New template: default to the term chosen in the dev bar.
  useEffect(() => {
    if (!isEdit && !form.term && termId) {
      setForm((current) => ({ ...current, term: termId }));
    }
  }, [isEdit, form.term, termId]);

  const semesterNumber = Number(form.semester);
  const validBasics = form.term && form.major && Number.isInteger(semesterNumber) && semesterNumber >= 1;

  const offeringsQuery = useApiQuery(
    validBasics
      ? `/schedule-lookups/offerings?termId=${form.term}&major=${form.major}&semester=${semesterNumber}`
      : null,
  );
  const offerings = useMemo(() => offeringsQuery.data?.offerings ?? [], [offeringsQuery.data]);

  const slotIndex = useMemo(() => {
    const index = new Map();
    for (const offering of offerings) {
      for (const slot of offering.slots) index.set(slot.id, { slot, offering });
    }
    return index;
  }, [offerings]);

  // Drop selections that don't belong to the current term/major/semester.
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
        .map(({ slot, offering }) => ({
          ...slot,
          courseCode: offering.courseCode,
          courseName: offering.courseName,
        })),
    [selected, slotIndex],
  );

  const conflicts = useMemo(() => findConflicts(sessions), [sessions]);

  const issues = useMemo(() => {
    const list = [];
    if (!form.term) list.push('Choose a term.');
    if (!Number.isInteger(semesterNumber) || semesterNumber < 1) list.push('Enter a semester of 1 or more.');
    if (!form.studyGroup.trim()) list.push('Enter a study group.');
    if (selected.length === 0) list.push('Select at least one course session.');

    for (const offering of offerings) {
      const chosen = offering.slots.filter((slot) => selectedIds.has(slot.id));
      if (chosen.length === 0) continue;

      for (const type of SESSION_TYPES) {
        const required = offering.requiredSessions[type];
        const count = chosen.filter((slot) => slot.type === type).length;
        if (count !== required) {
          list.push(`${offering.courseCode}: choose ${plural(required, TYPE_LABEL[type].toLowerCase())} (${count} selected).`);
        }
      }
    }

    for (const [first, second] of conflicts.pairs) {
      list.push(
        `${first.courseCode} ${TYPE_LABEL[first.type].toLowerCase()} and ${second.courseCode} ${TYPE_LABEL[
          second.type
        ].toLowerCase()} overlap on ${first.day}.`,
      );
    }

    return list;
  }, [form, semesterNumber, selected, offerings, selectedIds, conflicts]);

  function updateField(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  function toggleSlot(offering, slot) {
    setSelected((current) => {
      if (current.includes(slot.id)) return current.filter((id) => id !== slot.id);

      const required = offering.requiredSessions[slot.type];
      const sameType = current.filter((id) => {
        const entry = slotIndex.get(id);
        return entry?.offering.id === offering.id && entry.slot.type === slot.type;
      });

      // Replace the oldest choice once the required count is reached.
      const toDrop = sameType.length >= required ? sameType.slice(0, sameType.length - required + 1) : [];
      return [...current.filter((id) => !toDrop.includes(id)), slot.id];
    });
  }

  function clearOffering(offering) {
    const ids = new Set(offering.slots.map((slot) => slot.id));
    setSelected((current) => current.filter((id) => !ids.has(id)));
  }

  // Shortcut: pick every course's sessions that belong to the same group number.
  function fillFromGroup() {
    const group = form.studyGroup.trim();
    const next = [];

    for (const offering of offerings) {
      const inGroup = offering.slots.filter((slot) => slot.groupNumber === group);
      if (inGroup.length === 0) continue;

      for (const type of SESSION_TYPES) {
        const required = offering.requiredSessions[type];
        next.push(...inGroup.filter((slot) => slot.type === type).slice(0, required).map((slot) => slot.id));
      }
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
      semester: semesterNumber,
      studyGroup: form.studyGroup.trim(),
      slots: selected,
    };

    try {
      await api(isEdit ? `/schedule-templates/${templateId}` : '/schedule-templates', {
        method: isEdit ? 'PUT' : 'POST',
        body,
      });
      navigate('/coordinator/templates', {
        state: {
          notice: `${body.major} semester ${body.semester}, group ${body.studyGroup} saved as a draft. Publish it so students can be assigned.`,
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
      await api(`/schedule-templates/${templateId}/unpublish`, { method: 'PATCH' });
      existing.reload();
    } catch (requestError) {
      setSaveError(requestError);
    } finally {
      setUnpublishing(false);
    }
  }

  if (isEdit && existing.loading && !template) return <LoadingBlock label="Loading template" />;
  if (isEdit && existing.error) return <ErrorNotice error={existing.error} onRetry={existing.reload} />;

  return (
    <form onSubmit={handleSave} noValidate className="pb-28">
      <PageHeader
        title={isEdit ? `Template: ${form.major} semester ${form.semester}, group ${form.studyGroup}` : 'New schedule template'}
        description="Pick the lecture, tutorial and lab sessions every student in this group will attend."
        actions={
          <Link to="/coordinator/templates" className={buttonSecondary}>
            Back to templates
          </Link>
        }
      />

      {readOnly && (
        <div className="mb-6">
          <Notice
            tone="info"
            title="This template is published"
            action={
              <button type="button" className={buttonSecondary} onClick={handleUnpublish} disabled={unpublishing}>
                {unpublishing ? 'Unpublishing…' : 'Unpublish to edit'}
              </button>
            }
          >
            Published templates can't be changed. Students already assigned keep their current schedule.
          </Notice>
        </div>
      )}

      <fieldset disabled={readOnly} className="space-y-8">
        <section aria-labelledby="details-heading">
          <h2 id="details-heading" className="mb-3 text-lg font-bold">
            Details
          </h2>
          <div className="grid gap-4 rounded-lg border border-line bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Term" htmlFor="term">
              <select id="term" className={inputClass} value={form.term} onChange={updateField('term')}>
                <option value="">Choose a term</option>
                {terms.map((term) => (
                  <option key={term.id} value={term.id}>
                    {term.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Major" htmlFor="major">
              <select id="major" className={inputClass} value={form.major} onChange={updateField('major')}>
                <option value="CS">CS</option>
                <option value="DMET">DMET</option>
              </select>
            </Field>
            <Field label="Semester" htmlFor="semester">
              <input
                id="semester"
                type="number"
                min="1"
                inputMode="numeric"
                className={inputClass}
                value={form.semester}
                onChange={updateField('semester')}
              />
            </Field>
            <Field label="Study group" htmlFor="studyGroup" hint="For example 1, 2 or 3.">
              <input
                id="studyGroup"
                className={inputClass}
                value={form.studyGroup}
                onChange={updateField('studyGroup')}
              />
            </Field>
          </div>
        </section>

        <section aria-labelledby="sessions-heading">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="sessions-heading" className="text-lg font-bold">
              Sessions
            </h2>
            {offerings.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={buttonSecondary}
                  onClick={fillFromGroup}
                  disabled={!form.studyGroup.trim()}
                >
                  Use group {form.studyGroup.trim() || '…'} sessions
                </button>
                <button type="button" className={buttonSecondary} onClick={() => setSelected([])} disabled={selected.length === 0}>
                  Clear all
                </button>
              </div>
            )}
          </div>

          {!validBasics ? (
            <EmptyState title="Fill in the details first">
              Choose a term, major and semester to see the courses available to that group.
            </EmptyState>
          ) : offeringsQuery.loading && !offeringsQuery.data ? (
            <LoadingBlock label="Loading courses" />
          ) : offeringsQuery.error ? (
            <ErrorNotice error={offeringsQuery.error} onRetry={offeringsQuery.reload} />
          ) : offerings.length === 0 ? (
            <EmptyState title="No published courses for this group">
              No published course offering in this term is open to {form.major} semester {form.semester}.
            </EmptyState>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {offerings.map((offering) => (
                <OfferingCard
                  key={offering.id}
                  offering={offering}
                  selectedIds={selectedIds}
                  onToggle={toggleSlot}
                  onClear={clearOffering}
                  disabled={readOnly}
                />
              ))}
            </div>
          )}
        </section>
      </fieldset>

      <section aria-labelledby="preview-heading" className="mt-8">
        <h2 id="preview-heading" className="mb-3 text-lg font-bold">
          Weekly preview
        </h2>
        {sessions.length === 0 ? (
          <EmptyState title="Nothing selected yet">Selected sessions appear on the weekly grid here.</EmptyState>
        ) : (
          <WeeklySchedule sessions={sessions} conflictIds={conflicts.ids} />
        )}
      </section>

      {!readOnly && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="min-w-0 flex-1 text-sm" aria-live="polite">
              {saveError ? (
                <p className="font-medium text-danger">
                  {saveError.message}
                  {saveError.body?.errors && `: ${saveError.body.errors.join(', ')}`}
                </p>
              ) : issues.length > 0 ? (
                <p className="text-danger">
                  <span className="font-semibold">{plural(issues.length, 'thing')} to fix: </span>
                  {issues.slice(0, 2).join(' ')}
                  {issues.length > 2 && ` And ${issues.length - 2} more.`}
                </p>
              ) : (
                <p className="text-success">
                  {plural(sessions.length, 'session')} selected, no conflicts. Ready to save.
                </p>
              )}
            </div>
            <button type="submit" className={buttonPrimary} disabled={saving || issues.length > 0}>
              {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create template'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
