import { useState } from 'react'
import { useDevSession } from '../DevSessionContext'
import { useApiQuery } from '../hooks/useApiQuery'
import WeeklySchedule, { DaysOffSummary } from '../components/WeeklySchedule'
import { EmptyState, ErrorNotice, LoadingBlock, NeedsStudent, PageHeader } from '../components/ui'
import { groupForTutorial, placementLabel } from '../utils/groups'

// Req 34: eligible destination groups for a whole-schedule swap.
export default function SwapGroupsPage() {
  const { studentId, termId, term } = useDevSession();
  const [chosenGroup, setChosenGroup] = useState(null);

  const ready = studentId && termId;
  const swap = useApiQuery(ready ? `/students/${studentId}/swap-eligible-groups?termId=${termId}` : null, {
    asStudent: true,
  });
  const current = useApiQuery(ready ? `/students/${studentId}/schedule?termId=${termId}` : null, {
    asStudent: true,
  });

  if (!ready) return <NeedsStudent />;
  if (swap.loading && !swap.data) return <LoadingBlock label="Loading swap groups" />;

  if (swap.error?.status === 404) {
    return (
      <>
        <PageHeader title="Swap groups" />
        <EmptyState title="No schedule to swap">
          You need a processed schedule in {term?.name ?? 'this term'} before you can look for a
          group to swap into.
        </EmptyState>
      </>
    );
  }

  if (swap.error?.status === 400) {
    return (
      <>
        <PageHeader title="Swap groups" />
        <EmptyState title="Swaps aren't available for your account">{swap.error.message}</EmptyState>
      </>
    );
  }

  if (swap.error) return <ErrorNotice error={swap.error} onRetry={swap.reload} />;

  const result = swap.data?.swapEligibleGroups;
  if (!result) return null;

  const groups = result.eligibleGroups;
  const selected = groups.find((group) => group.studyGroup === chosenGroup) ?? groups[0];

  return (
    <>
      <PageHeader
        title="Swap groups"
        description={`Tutorials in ${result.term.name} with exactly your courses: ${result.courseCodes.join(', ')}. You're in ${placementLabel(result.currentGroup).toLowerCase()}.`}
      />

      {groups.length === 0 ? (
        <EmptyState title="No tutorial matches your courses">
          No other tutorial this term has the same set of courses as you, so a whole-schedule swap
          isn't possible right now.
        </EmptyState>
      ) : (
        <div className="space-y-5">
          <div role="tablist" aria-label="Eligible tutorials" className="flex flex-wrap gap-2">
            {groups.map((group) => {
              const active = group.studyGroup === selected.studyGroup;
              return (
                <button
                  key={group.templateId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setChosenGroup(group.studyGroup)}
                  className={`rounded-lg border px-4 py-2 text-left ${
                    active
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-white text-ink hover:border-brand'
                  }`}
                >
                  <span className="block text-sm font-bold">Tutorial {group.studyGroup}</span>
                  <span className={`block text-xs ${active ? 'text-white/80' : 'text-muted'}`}>
                    Group {groupForTutorial(group.studyGroup)}
                    {groupForTutorial(group.studyGroup) === groupForTutorial(result.currentGroup) ? ' (same lectures)' : ' (different lectures)'}
                  </span>
                </button>
              );
            })}
          </div>

          <section role="tabpanel" aria-label={`Tutorial ${selected.studyGroup} schedule`} className="space-y-3">
            <h2 className="text-lg font-bold">{placementLabel(selected.studyGroup)}: weekly schedule</h2>
            <DaysOffSummary daysOff={selected.daysOff} />
            <WeeklySchedule sessions={selected.sessions} />
          </section>

          {current.data?.schedule && (
            <details className="group rounded-lg border border-line bg-white px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold text-brand">
                Compare with your current schedule (tutorial {result.currentGroup})
              </summary>
              <div className="mt-4 space-y-3">
                <DaysOffSummary daysOff={current.data.schedule.daysOff} />
                <WeeklySchedule sessions={current.data.schedule.sessions} showLegend={false} />
              </div>
            </details>
          )}
        </div>
      )}
    </>
  );
}
