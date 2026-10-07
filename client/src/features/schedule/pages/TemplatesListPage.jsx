import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { api } from '../api'
import { useDevSession } from '../DevSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import {
  EmptyState,
  ErrorNotice,
  LoadingBlock,
  Notice,
  PageHeader,
  StatusPill,
  buttonPrimary,
  buttonQuiet,
  inputClass,
} from '../components/ui'

// Coordinator: all templates for the selected term, with publish controls.
export default function TemplatesListPage() {
  const { termId, term } = useDevSession();
  const location = useLocation();
  const navigate = useNavigate();

  const [major, setMajor] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice ?? null);

  const params = new URLSearchParams();
  if (termId) params.set('termId', termId);
  if (major) params.set('major', major);

  const { data, error, loading, reload } = useApiQuery(termId ? `/schedule-templates?${params}` : null);

  async function togglePublish(template) {
    const action = template.isPublished ? 'unpublish' : 'publish';
    setBusyId(template.id);
    setActionError(null);
    setNotice(null);

    try {
      await api(`/schedule-templates/${template.id}/${action}`, { method: 'PATCH' });
      setNotice(
        `${template.major} semester ${template.semester}, group ${template.studyGroup} ${
          action === 'publish' ? 'published' : 'unpublished'
        }.`,
      );
      reload();
    } catch (requestError) {
      setActionError(requestError);
    } finally {
      setBusyId(null);
    }
  }

  const templates = data?.templates ?? [];

  return (
    <>
      <PageHeader
        title="Schedule templates"
        description={`Standard schedules for normal students in ${term?.name ?? 'the selected term'}. Students can only be assigned to published templates.`}
        actions={
          <button type="button" className={buttonPrimary} onClick={() => navigate('/coordinator/templates/new')}>
            New template
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-4">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Major</span>
          <select className={`${inputClass} w-40`} value={major} onChange={(event) => setMajor(event.target.value)}>
            <option value="">All majors</option>
            <option value="CS">CS</option>
            <option value="DMET">DMET</option>
          </select>
        </label>
      </div>

      <div className="mb-4 space-y-3">
        {notice && <Notice tone="success">{notice}</Notice>}
        {actionError && <ErrorNotice error={actionError} />}
      </div>

      {!termId ? (
        <EmptyState title="No term selected">Choose a term in the bar at the top of the page.</EmptyState>
      ) : loading && !data ? (
        <LoadingBlock label="Loading templates" />
      ) : error ? (
        <ErrorNotice error={error} onRetry={reload} />
      ) : templates.length === 0 ? (
        <EmptyState
          title="No templates yet"
          action={
            <Link to="/coordinator/templates/new" className={buttonPrimary}>
              Create the first template
            </Link>
          }
        >
          Create a template for each major, semester and study group in {term?.name}.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-paper/60 text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Major</th>
                <th scope="col" className="px-4 py-3 font-medium">Semester</th>
                <th scope="col" className="px-4 py-3 font-medium">Group</th>
                <th scope="col" className="px-4 py-3 font-medium">Courses</th>
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {templates.map((template) => (
                <tr key={template.id}>
                  <td className="px-4 py-3 font-semibold">{template.major}</td>
                  <td className="px-4 py-3 tabular-nums">{template.semester}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{template.studyGroup}</td>
                  <td className="px-4 py-3 text-muted">
                    {template.courseCodes.join(', ')}
                    <span className="block text-xs">{template.slotCount} sessions</span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill published={template.isPublished} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <Link to={`/coordinator/templates/${template.id}/edit`} className={buttonQuiet}>
                        {template.isPublished ? 'View' : 'Edit'}
                      </Link>
                      <button
                        type="button"
                        className={buttonQuiet}
                        disabled={busyId === template.id}
                        onClick={() => togglePublish(template)}
                      >
                        {busyId === template.id ? 'Saving…' : template.isPublished ? 'Unpublish' : 'Publish'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
