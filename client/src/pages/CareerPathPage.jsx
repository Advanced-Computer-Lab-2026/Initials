import { useEffect, useRef, useState } from 'react'
import { getCareerPaths, getRecommendations } from '../api/career'
import PathSelector from '../components/career/PathSelector'
import SkillPicker from '../components/career/SkillPicker'
import RecommendationResults from '../components/career/RecommendationResults'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'
import './CareerPathPage.css'

const EMPTY_SELECTION = { pathId: null, skillIds: [] }

export default function CareerPathPage() {
  const [paths, setPaths] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [selection, setSelection] = useState(EMPTY_SELECTION)
  const [answer, setAnswer] = useState(null)
  const [resultsError, setResultsError] = useState(null)
  const [retry, setRetry] = useState(0)
  const skillsHeading = useRef(null)
  const focusSkills = useRef(false)

  useEffect(() => {
    let ignore = false
    getCareerPaths()
      .then((list) => { if (!ignore) setPaths(list) })
      .catch((error) => { if (!ignore) setLoadError(error) })
    return () => { ignore = true }
  }, [loadAttempt])

  useEffect(() => {
    if (!selection.pathId) return undefined
    const controller = new AbortController()
    getRecommendations(selection.pathId, selection.skillIds, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setAnswer({ selection, retry, result }) })
      .catch((error) => { if (!controller.signal.aborted) setResultsError({ selection, retry, error }) })
    return () => controller.abort()
  }, [selection, retry])

  useEffect(() => {
    if (focusSkills.current && skillsHeading.current) {
      skillsHeading.current.focus({ preventScroll: true })
      focusSkills.current = false
    }
  }, [selection.pathId])

  const selectedPath = paths?.find((path) => path._id === selection.pathId)
  const result = answer?.selection.pathId === selection.pathId ? answer.result : null
  const error = resultsError?.selection === selection && resultsError.retry === retry ? resultsError.error : null
  const loadingResults = selectedPath && !error && (answer?.selection !== selection || answer?.retry !== retry)

  function choosePath(pathId) {
    focusSkills.current = !selection.pathId
    setAnswer(null)
    setSelection({ pathId, skillIds: [] })
  }

  function toggleSkill(skillId) {
    setSelection(({ pathId, skillIds }) => ({
      pathId,
      skillIds: skillIds.includes(skillId) ? skillIds.filter((id) => id !== skillId) : [...skillIds, skillId],
    }))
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
  } else if (!selectedPath) {
    content = (
      <div className="career-layout">
        <div className="career-setup">
          <PathSelector paths={paths} onSelect={choosePath} />
        </div>
        <section className="career-results" aria-labelledby="career-results-heading">
          <header className="career-results-header">
            <h2 id="career-results-heading">Recommended electives</h2>
          </header>
          <EmptyState title="Choose a career path" boxed={false} />
        </section>
      </div>
    )
  } else {
    content = (
      <div className="career-layout">
        <div className="career-setup">
          <PathSelector paths={paths} selectedId={selection.pathId} onSelect={choosePath} />
          <section className="career-skill-step" aria-labelledby="career-skills-heading" key={selectedPath._id}>
            <h2 id="career-skills-heading" ref={skillsHeading} tabIndex={-1}>Select your skills</h2>
            <SkillPicker pathName={selectedPath.name} skills={selectedPath.skills} selectedIds={selection.skillIds} onToggle={toggleSkill} />
          </section>
        </div>

        <section className="career-results" aria-labelledby="career-results-heading">
          <header className="career-results-header">
            <h2 id="career-results-heading">Recommended electives</h2>
            <div className="career-results-caption">
              <p className="career-context">{selectedPath.name}</p>
              <span className="career-context" role="status">{loadingResults && result ? 'Updating matches…' : ''}</span>
            </div>
          </header>
          {!result && loadingResults && <Loading label="Finding electives…" />}
          {error && <ErrorNotice title="Elective matches could not be loaded" error={error} onRetry={() => setRetry((count) => count + 1)} />}
          {result && <RecommendationResults result={result} />}
        </section>
      </div>
    )
  }

  return (
    <div className="page">
      <PageHeader title="Career Path" description="Choose a path, then select your skills to see how they match its electives." />
      {content}
    </div>
  )
}
