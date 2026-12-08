import { useEffect, useState } from 'react'
import { getCareerPaths, getPreference, getRecommendations, savePreference } from '../api/career'
import PathSelector from '../components/career/PathSelector'
import SkillPicker from '../components/career/SkillPicker'
import RecommendationResults from '../components/career/RecommendationResults'
import { EmptyState, ErrorNotice, Loading, Notice, PageHeader } from '../components/ui'
import './CareerPathPage.css'

const DEBOUNCE_MS = 300
const NOTHING = { pathId: null, skillIds: [] }

// Same path and same skills (in any order) means the same selection.
const signature = ({ pathId, skillIds }) => `${pathId}|${[...skillIds].sort().join(',')}`

export default function CareerPathPage() {
  const [paths, setPaths] = useState(null) // null = still loading
  const [loadError, setLoadError] = useState(null)
  const [loadAttempt, setLoadAttempt] = useState(0)

  const [selection, setSelection] = useState(NOTHING)
  const [saved, setSaved] = useState(null) // signature of what is stored in the database
  const [preferenceWarning, setPreferenceWarning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const [answer, setAnswer] = useState(null) // { key, result } or { key, error }
  const [retry, setRetry] = useState(0)

  // 1. On page load: get the paths and the saved preference, then pre-select it.
  useEffect(() => {
    let ignore = false
    // A failed preference must not block the whole page, so it is caught on its own.
    const preference = getPreference().catch(() => 'failed')
    Promise.all([getCareerPaths(), preference])
      .then(([list, stored]) => {
        if (ignore) return
        setPaths(list)
        setPreferenceWarning(stored === 'failed')
        const path = stored && list.find((item) => item._id === stored.careerPathId)
        if (!path) return
        // Drop any saved skill that has since been removed from the path.
        const skillIds = stored.skillIds.filter((id) => path.skills.some((skill) => skill._id === id))
        const restored = { pathId: path._id, skillIds }
        setSelection(restored)
        setSaved(signature(restored))
      })
      .catch((error) => { if (!ignore) setLoadError(error) })
    return () => { ignore = true }
  }, [loadAttempt])

  // 2. Whenever the selection changes: wait 300 ms, then ask for recommendations.
  const requestKey = selection.pathId ? `${signature(selection)}#${retry}` : null

  useEffect(() => {
    if (!requestKey) return undefined
    const controller = new AbortController()
    const timer = setTimeout(() => {
      getRecommendations(selection.pathId, selection.skillIds, { signal: controller.signal })
        .then((result) => { if (!controller.signal.aborted) setAnswer({ key: requestKey, result }) })
        .catch((error) => { if (!controller.signal.aborted) setAnswer({ key: requestKey, error }) })
    }, DEBOUNCE_MS)
    // Runs when the selection changes again: cancel the timer and ignore the old response.
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // requestKey already describes the whole selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey])

  // An answer for an older selection counts as "still loading".
  const current = answer && answer.key === requestKey ? answer : null
  const selectedPath = paths?.find((path) => path._id === selection.pathId)
  const isSaved = saved !== null && saved === signature(selection)

  function choosePath(pathId) {
    setSaveError(null)
    setSelection({ pathId, skillIds: [] }) // a new path starts with no skills
  }

  function toggleSkill(skillId) {
    setSaveError(null)
    setSelection(({ pathId, skillIds }) => ({
      pathId,
      skillIds: skillIds.includes(skillId) ? skillIds.filter((id) => id !== skillId) : [...skillIds, skillId],
    }))
  }

  async function save() {
    const sent = selection
    setSaving(true)
    setSaveError(null)
    try {
      await savePreference(sent.pathId, sent.skillIds)
      setSaved(signature(sent))
    } catch (error) {
      setSaveError(error)
    } finally {
      setSaving(false)
    }
  }

  function reload() {
    setLoadError(null)
    setPaths(null)
    setLoadAttempt((count) => count + 1)
  }

  let content
  if (loadError) {
    content = <ErrorNotice error={loadError} onRetry={reload} />
  } else if (!paths) {
    content = <Loading label="Loading career paths…" />
  } else if (!paths.length) {
    content = <EmptyState title="No career paths yet">Career paths have not been set up. Please check back later.</EmptyState>
  } else {
    content = (
      <div className="career-layout">
        <div className="panel panel-body career-selection">
          {preferenceWarning && <Notice tone="info">Your saved choice could not be loaded. You can still pick a path.</Notice>}
          <PathSelector paths={paths} selectedId={selection.pathId} onSelect={choosePath} />
          {selectedPath && <SkillPicker skills={selectedPath.skills} selectedIds={selection.skillIds} onToggle={toggleSkill} />}
          {saveError && <ErrorNotice title="Your preference was not saved" error={saveError} />}
          <div className="career-save">
            <button type="button" className="btn btn-primary" onClick={save} disabled={!selectedPath || saving || isSaved}>
              {saving ? 'Saving…' : 'Save my preference'}
            </button>
            <span className="muted" role="status">{isSaved ? 'Saved' : ''}</span>
          </div>
        </div>

        <div className="career-results" aria-live="polite">
          {!requestKey && <EmptyState title="No path selected">Choose a career path to see elective suggestions.</EmptyState>}
          {requestKey && !current && <Loading label="Finding electives…" />}
          {current?.error && <ErrorNotice title="Suggestions could not be loaded" error={current.error} onRetry={() => setRetry((count) => count + 1)} />}
          {current?.result && <RecommendationResults result={current.result} />}
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <PageHeader title="Career Path" description="See which electives match the direction and skills you care about." />
      {content}
      <p className="career-footnote">
        Suggestions are based on skill coverage, not a prediction of career success. Discuss your choices with your advisor.
      </p>
    </div>
  )
}
