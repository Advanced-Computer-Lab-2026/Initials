import { useEffect, useRef, useState } from 'react'
import { getCareerExplorer } from '../api/career'
import Icon from '../components/Icon'
import SkillPicker from '../components/career/SkillPicker'
import { EmptyState, ErrorNotice, Loading, PageHeader } from '../components/ui'
import './CareerPathPage.css'

const tabs = [
  { id: 'electives', label: 'Electives' },
  { id: 'assessment', label: 'Know Where You Stand' },
]

const skillKey = ({ name }) => name.trim().toLowerCase()
const uniqueSkills = (skills) => [...new Map(skills.map((skill) => [skillKey(skill), skill])).values()]

function matchSkills(skills, selectedKeys) {
  const unique = uniqueSkills(skills)
  const matched = unique.filter((skill) => selectedKeys.has(skillKey(skill)))
  const missing = unique.filter((skill) => !selectedKeys.has(skillKey(skill)))
  const score = unique.length ? (100 * matched.length) / unique.length : null
  return { matched, missing, score, total: unique.length }
}

const byMatch = (a, b) => (b.match.score ?? -1) - (a.match.score ?? -1)
  || (a.code || a.name).localeCompare(b.code || b.name)

function SkillLine({ label, skills, matched = false }) {
  return (
    <div className={'career-skill-line' + (matched ? ' career-matched' : '')}>
      {matched ? <Icon name="check" /> : <span className="career-skill-dot" aria-hidden="true" />}
      <div><strong>{label}</strong><p>{skills.length ? skills.map(({ name }) => name).join(', ') : 'None'}</p></div>
    </div>
  )
}

function MatchRing({ score }) {
  return (
    <div className="career-ring" aria-label={score === null ? 'Skill mapping unavailable' : Math.round(score) + '% match'}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="20" className="career-ring-track" />
        {score > 0 && <circle cx="24" cy="24" r="20" pathLength="100" strokeDasharray={score + ' 100'}
          transform="rotate(-90 24 24)" className="career-ring-fill" />}
      </svg>
      <strong aria-hidden="true">{score === null ? '—' : Math.round(score) + '%'}</strong>
    </div>
  )
}


function Eligibility({ eligibility }) {
  if (!eligibility) return null
  if (eligibility.completed) return <p className="career-context">Already completed</p>
  if (!eligibility.missingPrerequisites.length) return null
  return <p className="career-context">Official prerequisites still needed: {eligibility.missingPrerequisites.map(({ code }) => code).join(', ')}</p>
}

function ElectiveList({ electives, assessment = false }) {
  if (!electives.length) return <p className="career-context">No electives are mapped to this path yet.</p>
  return (
    <ul className={'career-electives ' + (assessment ? 'career-elective-details' : 'career-course-grid')}>
      {electives.map(({ courseId, code, name, skills, match, eligibility }) => (
        <li key={courseId}>
          <div className="career-course-meta">
            {!assessment && <span className="career-icon"><Icon name="book" /></span>}
            <span className="career-code">{code}</span>
          </div>
          <div className="career-row-heading">
            <h3>{name}</h3>
            {assessment && <strong className="career-score">{match.score === null ? 'Skill mapping unavailable' : Math.round(match.score) + '% Match'}</strong>}
          </div>
          {assessment ? match.score !== null && (
            <div className="career-skill-breakdown">
              <SkillLine label="Matched Skills" skills={match.matched} matched />
              <SkillLine label="Skills to Develop" skills={match.missing} />
            </div>
          ) : (
            <div className="career-course-skills">
              <h4>Skills You'll Develop</h4>
              {skills.length ? <ul className="career-tags">
                {uniqueSkills(skills).map((skill) => <li className="career-skill-tag" key={skillKey(skill)}>{skill.name}</li>)}
              </ul> : <p className="career-context">Skill mapping unavailable</p>}
            </div>
          )}
          <Eligibility eligibility={eligibility} />
        </li>
      ))}
    </ul>
  )
}


function CareerExplorer({ data, tab }) {
  const [detailPathId, setDetailPathId] = useState(null)
  const detailHeading = useRef(null)
  const [pathId, setPathId] = useState('')
  const [selectedIds, setSelectedIds] = useState([])
  const [submitted, setSubmitted] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const path = data.paths.find(({ _id }) => _id === pathId)
  const skills = uniqueSkills(data.skills)
  const selected = skills.filter(({ _id }) => selectedIds.includes(_id))
  const selectedKeys = new Set(selected.map(skillKey))
  const ranked = submitted ? data.paths.map((item) => ({
    ...item,
    match: matchSkills(item.skills, selectedKeys),
    electives: item.electives.map((elective) => ({
      ...elective, match: matchSkills(elective.skills, selectedKeys),
    })).sort(byMatch),
  })).sort(byMatch) : []

  const detailPath = ranked.find(({ _id }) => _id === detailPathId)

  useEffect(() => {
    if (detailPathId) detailHeading.current?.focus()
  }, [detailPathId])

  function toggleSkill(id) {
    setDetailPathId(null)
    setSubmitted(false)
    setSelectedIds((ids) => ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id])
  }

  function submit(event) {
    event.preventDefault()
    if (!selectedIds.length) return
    setPickerOpen(false)
    setSubmitted(true)
  }

  return (
    <>
      <section className="career-panel" role="tabpanel" id="career-electives" aria-labelledby="career-tab-electives" hidden={tab !== 'electives'}>
        <div className="career-path-hero">
          <div className="career-section-intro">
            <span className="career-icon"><Icon name="layers" /></span>
            <div>
              <h2>{path?.name || 'Explore career paths'}</h2>
              {path?.description && <p className="career-context">{path.description}</p>}
            </div>
          </div>
          <label className="career-path-field">
            <span>{path ? 'Change career path' : 'Which career path are you interested in?'}</span>
            <select value={pathId} onChange={(event) => setPathId(event.target.value)}>
              <option value="">Select a career path</option>
              {data.paths.map(({ _id, name }) => <option key={_id} value={_id}>{name}</option>)}
            </select>
          </label>
        </div>

        {path && <section className="career-results" aria-labelledby="career-elective-heading">
          <div className="career-row-heading">
            <h2 id="career-elective-heading">Recommended Electives</h2>
            <span className="career-context">{path.electives.length} {path.electives.length === 1 ? 'course' : 'courses'}</span>
          </div>
          <ElectiveList electives={path.electives} />
        </section>}
      </section>
      <section className="career-panel" role="tabpanel" id="career-assessment" aria-labelledby="career-tab-assessment" hidden={tab !== 'assessment'}>
        <form className="career-assessment-form" onSubmit={submit}>
          <div className="career-section-intro">
            <span className="career-icon"><Icon name="user" /></span>
            <div>
              <h2>Discover Your Strengths</h2>
              <p className="career-context">Select the skills you already possess to discover your career compatibility.</p>
            </div>
          </div>
          <div className="career-selection">
            {selected.length > 0 && (
              <ul className="career-tags">
                {selected.map(({ _id, name }) => (
                  <li key={_id}><button type="button" aria-label={'Remove ' + name} onClick={() => toggleSkill(_id)}>{name} ×</button></li>
                ))}
              </ul>
            )}
            <SkillPicker skills={skills} selectedIds={selectedIds} onToggle={toggleSkill}
              open={tab === 'assessment' && pickerOpen} onOpenChange={setPickerOpen} />
          </div>
          <div className="career-form-actions">
            <span className="career-context" role="status">{selected.length} {selected.length === 1 ? 'skill' : 'skills'} selected</span>
            <button type="button" className="career-clear" disabled={!selected.length}
              onClick={() => { setSelectedIds([]); setSubmitted(false); setDetailPathId(null) }}>Clear All</button>
            <button type="submit" className="career-submit" disabled={!selected.length}>Find My Career Match</button>
          </div>
        </form>
        {submitted && <section className="career-results" aria-labelledby="career-ranked">
          <h2 id="career-ranked">Your Career Matches</h2>
          <p className="career-context">Percentages measure alignment with associated skills. They do not determine official academic eligibility or guarantee career suitability.</p>
          <div className="career-rankings">
            {ranked.map(({ _id, name, match }) => (
              <article className="career-rank" key={_id} data-selected={detailPathId === _id}>
                <div className="career-rank-main">
                  <div>
                    <span className="career-icon"><Icon name="layers" /></span>
                    <h3>{name}</h3>
                    <p className="career-context">{match.score === null ? 'Skill mapping unavailable'
                      : match.matched.length + ' of ' + match.total + ' skills matched'}</p>
                  </div>
                  <MatchRing score={match.score} />
                </div>
                <button type="button" className="career-explore" id={'career-explore-' + _id}
                  aria-expanded={detailPathId === _id} aria-controls={detailPathId === _id ? 'career-detail' : undefined}
                  onClick={() => setDetailPathId(detailPathId === _id ? null : _id)}>
                  Explore Electives <Icon name="chevron-right" />
                </button>
              </article>
            ))}
          </div>
          {detailPath && <section id="career-detail" className="career-detail" aria-labelledby="career-detail-heading">
            <div className="career-detail-header career-row-heading">
              <div>
                <h2 id="career-detail-heading" tabIndex={-1} ref={detailHeading}>Elective Compatibility</h2>
                <p className="career-context">{detailPath.name}</p>
              </div>
              <button type="button" className="career-clear" onClick={() => {
                setDetailPathId(null)
                document.getElementById('career-explore-' + detailPath._id)?.focus()
              }}>Close <Icon name="close" /></button>
            </div>
            <ElectiveList electives={detailPath.electives} assessment />
          </section>}

        </section>}
      </section>
    </>
  )
}


export default function CareerPathPage() {
  const [tab, setTab] = useState(tabs[0].id)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const tabButtons = useRef({})

  useEffect(() => {
    const controller = new AbortController()
    getCareerExplorer({ signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setData(result) })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure) })
    return () => controller.abort()
  }, [attempt])

  function handleTabKey(event) {
    const destination = { Home: tabs[0].id, End: tabs[1].id, ArrowLeft: tabs.find(({ id }) => id !== tab).id, ArrowRight: tabs.find(({ id }) => id !== tab).id }[event.key]
    if (!destination) return
    event.preventDefault()
    setTab(destination)
    tabButtons.current[destination]?.focus()
  }

  return (
    <div className="page career-page">
      <PageHeader title="Career Path" description="Explore electives by career path or compare your current skills across paths." />
      <div className="career-tabs" role="tablist" aria-label="Career Path" onKeyDown={handleTabKey}>
        {tabs.map(({ id, label }) => (
          <button type="button" role="tab" key={id} id={'career-tab-' + id} aria-controls={'career-' + id}
            aria-selected={tab === id} tabIndex={tab === id ? 0 : -1}
            ref={(node) => { tabButtons.current[id] = node }} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {error ? <ErrorNotice error={error} onRetry={() => { setError(null); setAttempt((n) => n + 1) }} />
        : !data ? <Loading label="Loading career paths…" />
        : !data.paths.length ? <EmptyState title="No career paths yet">Check back once career paths have been set up.</EmptyState>
        : <CareerExplorer data={data} tab={tab} />}
    </div>
  )
}
