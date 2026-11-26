import { TermPicker } from '../components/ScheduleLayout';
import PaginatedList from '../../../components/PaginatedList'
import Icon from '../../../components/Icon'
import { Badge } from '../../../components/ui'
import '../GroupsWorkspace.css'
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
  buttonPrimary,
  buttonQuiet,
  buttonSecondary,
  inputClass,
} from '../components/ui'
import { TUTORIALS_PER_GROUP } from '../utils/groups'

export default function GroupsPage() {
  const { termId } = useScheduleSession();
  const location = useLocation();

  const [major, setMajor] = useState('');
  const [search, setSearch] = useState('');
  const [selectedTutorials, setSelectedTutorials] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice ?? null);

  const params = new URLSearchParams();
  if (termId) params.set('termId', termId);
  if (major) params.set('major', major);

  const { data, error, loading, reload } = useApiQuery(termId ? `/lecture-groups?${params}` : null);
  const groups = data?.groups ?? [];
  const visibleGroups = groups.filter(group =>
    `${group.major} semester ${group.semester} group ${group.groupNumber} ${group.courseCodes.join(' ')}`
      .toLowerCase().includes(search.trim().toLowerCase()),
  );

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
    <div className="groups-workspace">
      <PageHeader
        title="Groups and tutorials"
        actions={
          <Link to="/coordinator/groups/new" className={buttonPrimary}>
            <Icon name="plus" /> New group
          </Link>
        }
      />

      <div className="groups-toolbar">
        <label className="groups-search">
          <span className="sr-only">Search groups or courses</span>
          <Icon name="search" />
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search groups or courses" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Major</span>
          <select className={`${inputClass} w-40`} value={major} onChange={(event) => setMajor(event.target.value)}>
            <option value="">All majors</option>
            <option value="CS">CS</option>
            <option value="DMET">DMET</option>
          </select>
        </label>
        <TermPicker />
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
          title={major ? `No ${major} groups this term` : "No groups yet"}
          action={
            <Link to="/coordinator/groups/new" className={buttonPrimary}>
              Create the first group
            </Link>
          }
        >
          Start with a group: choose its lectures and days off. Then add tutorials to it.
        </EmptyState>
      ) : (
        <PaginatedList className="groups-list" defaultPageSize={6} showPageSize={false} noun="groups">
          {visibleGroups.map((group) => {
            const full = group.tutorials.length >= TUTORIALS_PER_GROUP;
            const workweekOff = group.daysOff.filter((day) => day !== 'Friday');
            const tutorial = group.tutorials.find(item => item.id === selectedTutorials[group.id]) ?? group.tutorials[0];

            return (
              <section key={group.id} className="groups-item" aria-labelledby={`group-${group.id}`}>
                <header className="groups-summary">
                  <span className="groups-symbol"><Icon name="users" /></span>
                  <span className="groups-identity"><strong id={`group-${group.id}`}>Group {group.groupNumber}</strong><span>{group.major} · Semester {group.semester}</span></span>
                  <span className="groups-tutorial-count"><span>Tutorial range {group.tutorialRange.from}–{group.tutorialRange.to}</span><span>{group.tutorials.length} of {TUTORIALS_PER_GROUP} tutorials</span></span>
                </header>
                <div className="groups-detail-header">
                  <dl className="groups-metadata">
                    <div><dt>Lectures</dt><dd>{group.courseCodes.join(', ') || 'None selected'}</dd></div>
                    <div><dt>Days off</dt><dd>{[...workweekOff, 'Friday'].join(', ')}</dd></div>
                  </dl>
                  <div className="groups-actions">
                    <Link to={`/coordinator/groups/${group.id}/edit`} className={buttonSecondary}>
                      Edit group
                    </Link>
                    {full ? (
                      <span className="groups-full">
                        All {TUTORIALS_PER_GROUP} tutorials exist
                      </span>
                    ) : (
                      <Link to={`/coordinator/groups/${group.id}/tutorials/new`} className={buttonPrimary}>
                        Add tutorial
                      </Link>
                    )}
                  </div>
                </div>

                {group.tutorials.length === 0 ? (
                  <p className="groups-empty">
                    No tutorials yet. Add a tutorial to select its sessions.
                  </p>
                ) : (
                  <ul className="groups-tutorials">
                          <li key={tutorial.id}>
                            <div className="groups-tutorial-identity">
                              <label className="sr-only" htmlFor={`tutorial-${group.id}`}>Tutorial for {group.major} semester {group.semester}, group {group.groupNumber}</label>
                              <select id={`tutorial-${group.id}`} value={tutorial.id} onChange={event => setSelectedTutorials(current => ({ ...current, [group.id]: event.target.value }))}>
                                {group.tutorials.map(item => <option key={item.id} value={item.id}>Tutorial {item.studyGroup}</option>)}
                              </select>
                              <span>{tutorial.slotCount} sessions</span>
                            </div>
                            <div>
                              <Badge tone={tutorial.isPublished ? 'success' : 'warning'}>{tutorial.isPublished ? 'Published' : 'Draft'}</Badge>
                            </div>
                              <div className="groups-actions">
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
                          </li>
                  </ul>
                )}
              </section>
            );
          })}
        </PaginatedList>
      )}
      {groups.length > 0 && visibleGroups.length === 0 && <EmptyState title="No matching groups">Try another group number, semester or course code.</EmptyState>}
    </div>
  );
}
