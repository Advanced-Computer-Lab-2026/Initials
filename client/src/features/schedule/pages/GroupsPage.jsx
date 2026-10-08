import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../api'
import { useScheduleSession } from '../ScheduleSessionContext'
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
  buttonSecondary,
  inputClass,
} from '../components/ui'
import { TUTORIALS_PER_GROUP } from '../utils/groups'

// Coordinator (Req 28 / 29): every group in the term with its tutorials.
// A group holds the shared lectures and days off; each tutorial adds its
// own tutorial and lab sessions on top.
export default function GroupsPage() {
  const { termId, term } = useScheduleSession();
  const location = useLocation();

  const [major, setMajor] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice ?? null);

  const params = new URLSearchParams();
  if (termId) params.set('termId', termId);
  if (major) params.set('major', major);

  const { data, error, loading, reload } = useApiQuery(termId ? `/lecture-groups?${params}` : null);
  const groups = data?.groups ?? [];

  async function runAction(id, request, successMessage) {
    setBusyId(id);
    setActionError(null);
    setNotice(null);
    try {
      await request();
      setNotice(successMessage);
      reload();
    } catch (requestError) {
      setActionError(requestError);
    } finally {
      setBusyId(null);
    }
  }

  function togglePublish(tutorial) {
    const action = tutorial.isPublished ? 'unpublish' : 'publish';
    return runAction(
      tutorial.id,
      () => api(`/schedule-templates/${tutorial.id}/${action}`, { method: 'PATCH' }),
      `Tutorial ${tutorial.studyGroup} ${action === 'publish' ? 'published' : 'unpublished'}.`,
    );
  }

  function deleteTutorial(tutorial) {
    if (!window.confirm(`Delete tutorial ${tutorial.studyGroup}? This can't be undone.`)) return;
    return runAction(
      tutorial.id,
      () => api(`/schedule-templates/${tutorial.id}`, { method: 'DELETE' }),
      `Tutorial ${tutorial.studyGroup} deleted.`,
    );
  }

  return (
    <>
      <PageHeader
        title="Groups and tutorials"
        description={`Each group has ${TUTORIALS_PER_GROUP} tutorials (group 1: tutorials 1–${TUTORIALS_PER_GROUP}, group 2: ${
          TUTORIALS_PER_GROUP + 1
        }–${TUTORIALS_PER_GROUP * 2}, and so on). Tutorials share their group's lectures and days off. Students can only be placed in published tutorials.`}
        actions={
          <Link to="/coordinator/groups/new" className={buttonPrimary}>
            New group
          </Link>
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
        <LoadingBlock label="Loading groups" />
      ) : error ? (
        <ErrorNotice error={error} onRetry={reload} />
      ) : groups.length === 0 ? (
        <EmptyState
          title="No groups yet"
          action={
            <Link to="/coordinator/groups/new" className={buttonPrimary}>
              Create the first group
            </Link>
          }
        >
          Start with a group: choose its lectures and days off. Then add tutorials to it.
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => {
            const full = group.tutorials.length >= TUTORIALS_PER_GROUP;
            const workweekOff = group.daysOff.filter((day) => day !== 'Friday');

            return (
              <section key={group.id} className="overflow-hidden rounded-lg border border-line bg-white" aria-labelledby={`group-${group.id}`}>
                <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-paper/60 px-4 py-3">
                  <div>
                    <h2 id={`group-${group.id}`} className="text-lg font-bold">
                      {group.major} semester {group.semester}, group {group.groupNumber}
                    </h2>
                    <p className="text-sm text-muted">
                      Tutorials {group.tutorialRange.from}–{group.tutorialRange.to}. Lectures:{' '}
                      {group.courseCodes.join(', ') || 'none'}. Days off:{' '}
                      {workweekOff.length ? `${workweekOff.join(', ')} and Friday` : 'Friday only'}.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link to={`/coordinator/groups/${group.id}/edit`} className={buttonSecondary}>
                      Edit group
                    </Link>
                    {full ? (
                      <span className={`${buttonPrimary} pointer-events-none opacity-50`} aria-disabled="true">
                        All {TUTORIALS_PER_GROUP} tutorials exist
                      </span>
                    ) : (
                      <Link to={`/coordinator/groups/${group.id}/tutorials/new`} className={buttonPrimary}>
                        Add tutorial
                      </Link>
                    )}
                  </div>
                </header>

                {group.tutorials.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-muted">
                    No tutorials yet. Add one to pick its tutorial and lab sessions.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-left text-sm">
                      <thead className="text-muted">
                        <tr>
                          <th scope="col" className="px-4 py-2 font-medium">Tutorial</th>
                          <th scope="col" className="px-4 py-2 font-medium">Sessions</th>
                          <th scope="col" className="px-4 py-2 font-medium">Status</th>
                          <th scope="col" className="px-4 py-2 text-right font-medium">
                            <span className="sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {group.tutorials.map((tutorial) => (
                          <tr key={tutorial.id}>
                            <td className="px-4 py-2 font-semibold">T{tutorial.studyGroup}</td>
                            <td className="px-4 py-2 tabular-nums text-muted">{tutorial.slotCount}</td>
                            <td className="px-4 py-2">
                              <StatusPill published={tutorial.isPublished} />
                            </td>
                            <td className="px-4 py-2">
                              <div className="flex justify-end gap-1">
                                <Link to={`/coordinator/tutorials/${tutorial.id}/edit`} className={buttonQuiet}>
                                  {tutorial.isPublished ? 'View' : 'Edit'}
                                </Link>
                                <button
                                  type="button"
                                  className={buttonQuiet}
                                  disabled={busyId === tutorial.id}
                                  onClick={() => togglePublish(tutorial)}
                                >
                                  {busyId === tutorial.id ? 'Saving…' : tutorial.isPublished ? 'Unpublish' : 'Publish'}
                                </button>
                                {!tutorial.isPublished && (
                                  <button
                                    type="button"
                                    className={`${buttonQuiet} text-danger hover:bg-danger-soft`}
                                    disabled={busyId === tutorial.id}
                                    onClick={() => deleteTutorial(tutorial)}
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
